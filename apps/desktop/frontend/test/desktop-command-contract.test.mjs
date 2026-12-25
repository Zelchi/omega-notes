import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from './bun-test.mjs';
import ts from 'typescript';

const source = async path => (await readFile(new URL(path, import.meta.url), 'utf8')).replaceAll('\r\n', '\n');
const frontendRoot = fileURLToPath(new URL('../src/', import.meta.url));

const typescriptFiles = async directory => {
	const entries = await readdir(directory, { withFileTypes: true });
	const nested = await Promise.all(entries.map(entry => {
		const path = join(directory, entry.name);
		if (entry.isDirectory()) return typescriptFiles(path);
		return entry.isFile() && /\.(?:ts|tsx)$/.test(entry.name) ? [path] : [];
	}));
	return nested.flat();
};

const extractBloodArgs = body => new Set([
	...body.matchAll(/\barg(?:_str|_bool|_opt_bool|_opt)?(?:<[^()]+>)?\s*\(\s*args,\s*"([^"]+)"\)/g),
	...body.matchAll(/\barg_(?:str|bool|opt_str)_result\s*\(\s*request\.args\.clone\(\),\s*"([^"]+)"\)/g),
	...body.matchAll(/request\.args\.get_view\("([^"]+)"\)/g),
	...body.matchAll(/channel_id\s*\(\s*request\.args\.clone\(\),\s*"([^"]+)"\)/g),
].map(match => match[1]));

test('backend commands match the shared allowlist, Blood dispatch, frontend consumers, Electron and Electrobun bridges', async () => {
	const [allowlistText, dispatch, longCommands, protocolServer, electron, electrobun, electrobunApi] = await Promise.all([
		source('../../app/commands.json'),
		source('../../backend/src/protocol/dispatch.blood'),
		source('../../backend/src/protocol/long_commands.blood'),
		source('../../backend/src/protocol/server.blood'),
		source('../../app/electron/src/main.ts'),
		source('../../app/electrobun/src/bun/index.ts'),
		source('../src/shared/lib/desktop-electrobun.ts'),
	]);
	const mainBlood = `${longCommands}\n${protocolServer}`;
	const allowedCommands = JSON.parse(allowlistText);
	const allDispatched = [...dispatch.matchAll(/^\s*if command == "([^"]+)"\s*\{/gm)].map(match => match[1]);
	const hostInternalCommands = new Set(['resolve_note_image_path']);
	const dispatchedCommands = allDispatched.filter(command => !hostInternalCommands.has(command));
	assert.equal(new Set(allowedCommands).size, allowedCommands.length, 'allowlist has no duplicate commands');
	assert.equal(new Set(allDispatched).size, allDispatched.length, 'Blood dispatch has no duplicate command branches');
	assert.ok(allDispatched.includes('resolve_note_image_path'), 'Blood dispatch handles host-only resolve_note_image_path');
	assert.deepEqual([...dispatchedCommands].sort(), [...allowedCommands].sort());

	const frontend = (await Promise.all((await typescriptFiles(frontendRoot)).map(path => readFile(path, 'utf8')))).join('\n');
	const invokedCommands = new Set([...frontend.matchAll(/\b(?:invoke|invokeCancellable|command)(?:<[^>\n]*>)?\s*\(\s*["']([^"']+)["']/g)].map(match => match[1]));
	assert.deepEqual(allowedCommands.filter(command => !invokedCommands.has(command)), [], 'every backend command has a frontend consumer');

	const configPath = fileURLToPath(new URL('../tsconfig.json', import.meta.url));
	const configFile = ts.readConfigFile(configPath, ts.sys.readFile);
	assert.equal(configFile.error, undefined, 'frontend TypeScript config loads');
	const config = ts.parseJsonConfigFileContent(configFile.config, ts.sys, dirname(configPath));
	const frontendFiles = await typescriptFiles(frontendRoot);
	const program = ts.createProgram({ rootNames: frontendFiles, options: config.options });
	const checker = program.getTypeChecker();
	const frontendArguments = new Map();
	const addTypeProperties = (expression, keys) => {
		for (const property of checker.getPropertiesOfType(checker.getTypeAtLocation(expression))) keys.add(property.getName());
	};
	const addCallArguments = node => {
		if (ts.isCallExpression(node)
			&& ts.isIdentifier(node.expression)
			&& ['invoke', 'invokeCancellable', 'command'].includes(node.expression.text)
			&& ts.isStringLiteral(node.arguments[0])) {
			const command = node.arguments[0].text;
			const argument = node.arguments[1];
			const keys = frontendArguments.get(command) ?? new Set();
			if (argument && ts.isObjectLiteralExpression(argument)) {
				for (const property of argument.properties) {
					if (ts.isPropertyAssignment(property) || ts.isShorthandPropertyAssignment(property)) {
						if (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)) keys.add(property.name.text);
						else addTypeProperties(property.name, keys);
					} else if (ts.isSpreadAssignment(property)) addTypeProperties(property.expression, keys);
				}
			} else if (argument) addTypeProperties(argument, keys);
			if (node.expression.text === 'invokeCancellable') keys.add('operationId');
			frontendArguments.set(command, keys);
		}
		ts.forEachChild(node, addCallArguments);
	};
	for (const file of frontendFiles) {
		const sourceFile = program.getSourceFile(file);
		if (sourceFile) addCallArguments(sourceFile);
	}

	const bloodArguments = new Map();
	for (const [index, command] of allDispatched.entries()) {
		const marker = `if command == "${command}" {`;
		const start = dispatch.indexOf(marker);
		const next = index + 1 < allDispatched.length
			? dispatch.indexOf(`if command == "${allDispatched[index + 1]}" {`, start + marker.length)
			: dispatch.indexOf('fail derr("Unknown backend command")', start);
		const arm = dispatch.slice(start, next < 0 ? dispatch.length : next);
		const keys = extractBloodArgs(arm);
		const mainMarker = `if request.command == "${command}" {`;
		const mainStart = mainBlood.indexOf(mainMarker);
		if (mainStart >= 0) {
			const nextMain = mainBlood.indexOf('\n    if request.command == "', mainStart + mainMarker.length);
			const endMain = nextMain >= 0 ? nextMain : mainBlood.indexOf('\n    let result_val', mainStart + mainMarker.length);
			const mainArm = mainBlood.slice(mainStart, endMain >= 0 ? endMain : mainStart + 2500);
			for (const key of extractBloodArgs(mainArm)) keys.add(key);
		}
		bloodArguments.set(command, keys);
	}
	for (const command of allowedCommands) {
		const expected = bloodArguments.get(command) ?? new Set();
		const provided = frontendArguments.get(command) ?? new Set();
		assert.deepEqual([...expected].filter(key => !provided.has(key)), [], `${command} frontend provides every dispatch argument`);
		assert.deepEqual([...provided].filter(key => !expected.has(key)), [], `${command} frontend does not send unknown dispatch arguments`);
	}

	assert.match(electron, /commands\.has\(command\)[\s\S]*?return backend!\.invoke\(command, args\)/);
	const electrobunHostCommands = new Set([...electrobun.matchAll(/case "([a-z0-9_]+)":/g)].map(match => match[1]));
	assert.deepEqual([...electrobunHostCommands].filter(command => allowedCommands.includes(command)).sort(), ['updater_install', 'updater_ready'], 'Electrobun only overrides updater host commands');
	assert.match(electrobun, /COMMANDS\.has\(command\)[\s\S]*?return await backend!\.invoke\(command, args\)/);
	assert.match(electrobunApi, /Electroview\.defineRPC<DesktopRPC>/);
	assert.match(electrobunApi, /omegaEvent:/);
	assert.match(electrobunApi, /stageDropUrl/);
	assert.match(electrobunApi, /get_image_base_url/);
	assert.match(electrobunApi, /globalThis\.window\.omegaDesktop = api/);
});
