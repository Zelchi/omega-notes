import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from '../support/bun-test.mjs';
import {
	isMarkdownNotePath,
	isOmegaNotePath,
	suggestMarkdownFileName,
	suggestOmegaFileName,
} from '../../src/features/transform-notes/model/markdown-file-name.ts';

const source = async path => (await readFile(new URL(path, import.meta.url), 'utf8')).replaceAll('\r\n', '\n');

test('native and Markdown export file names sanitize titles and fall back safely', () => {
	assert.equal(suggestMarkdownFileName('Minha nota'), 'Minha nota.md');
	assert.equal(suggestOmegaFileName('Minha nota'), 'Minha nota.omega');
	assert.equal(suggestMarkdownFileName('a/b:c*?"<>|'), 'a_b_c______.md');
	assert.equal(suggestOmegaFileName('a/b:c*?"<>|'), 'a_b_c______.omega');
	assert.equal(suggestMarkdownFileName('  .  '), 'nota.md');
	assert.equal(suggestOmegaFileName('  .  '), 'nota.omega');
	assert.equal(suggestMarkdownFileName(''), 'nota.md');
	assert.equal(suggestOmegaFileName(''), 'nota.omega');
	assert.equal(suggestMarkdownFileName('x'.repeat(80)).length, 63);
	assert.equal(suggestOmegaFileName('x'.repeat(80)).length, 66);
	assert.equal(isOmegaNotePath('Caso.OMEGA'), true);
	assert.equal(isOmegaNotePath('Caso.md'), false);
	assert.equal(isMarkdownNotePath('Caso.md'), true);
	assert.equal(isMarkdownNotePath('Caso.markdown'), true);
	assert.equal(isMarkdownNotePath('Caso.omega'), false);
});

test('Transform panel keeps Import/Export and asks the format for text exports', async () => {
	const [titlebar, app, visibility, panel, styles, ptBr, en] = await Promise.all([
		source('../../src/app/ui/window-titlebar/index.tsx'),
		source('../../src/app/index.tsx'),
		source('../../src/app/model/window-visibility.ts'),
		source('../../src/features/transform-notes/ui/transform-panel/index.tsx'),
		source('../../src/features/transform-notes/ui/transform-panel/style.css.ts'),
		source('../../lang/pt-br.json').then(JSON.parse),
		source('../../lang/en.json').then(JSON.parse),
	]);
	const transformButton = titlebar.indexOf('props.t("transformOpen")');
	assert.ok(transformButton > titlebar.indexOf('<div class={styles.left}>'));
	assert.ok(transformButton < titlebar.indexOf('props.t("kanbanOpen")'));
	assert.match(titlebar, /<Icon name="box" size=\{16\} \/>/);
	assert.match(app, /TransformPanel = lazy\(\(\) => import\("@\/features\/transform-notes\/ui\/transform-panel"\)\)/);
	assert.match(app, /<Show when=\{transformMounted\(\)\}>[\s\S]*?<TransformPanel/);
	assert.match(visibility, /transform: "left"/);
	assert.match(panel, /id="transform-panel"/);
	assert.match(panel, /registerVisibilityAnimation\(element, presence\.exiting, "panel-left"\)/);
	assert.match(panel, /<Icon name="upload" size=\{15\} \/>[\s\S]*?props\.t\("transformImport"\)[\s\S]*?<Icon name="download" size=\{15\} \/>[\s\S]*?props\.t\("transformExport"\)/);
	assert.doesNotMatch(panel, /transformDownload|downloadButton/);
	assert.match(panel, /onDragOver=\{handleDragOver\}[\s\S]*?onDragLeave=\{handleDragLeave\}[\s\S]*?onDrop=\{handleDrop\}/);
	assert.match(panel, /files\.length !== 1/);
	assert.match(panel, /const canImport = \(\) => props\.vaultAvailable && !props\.busy && !props\.noteKind;/);
	assert.match(panel, /const canExport = \(\) => props\.vaultAvailable && !props\.busy && props\.noteKind === "text";/);
	assert.match(panel, /const isSupportedFile = \(file: File\): boolean => isOmegaFile\(file\) \|\| isMarkdownFile\(file\);/);
	assert.match(panel, /disabled=\{!canImport\(\)\} onClick=\{props\.onImport\}/);
	assert.match(panel, /disabled=\{!canExport\(\)\} onClick=\{requestExport\}/);
	assert.match(panel, /if \(!canExport\(\)\) return;\s*setExportChoiceOpen\(true\);/);
	assert.match(panel, /<h2 id="transform-export-heading" class=\{styles\.modalTitle\}>\{props\.t\("transformExportTitle"\)\}<\/h2>/);
	assert.match(panel, /<AsciiBackdrop placement="modal" \/>/);
	assert.match(panel, /<Button ref=\{firstFormatButton\} class=\{styles\.actionButton\} type="button" onClick=\{\(\) => chooseFormat\("omega"\)\}>\s*\.omega\s*<\/Button>/);
	assert.match(panel, /<Button class=\{styles\.actionButton\} type="button" onClick=\{\(\) => chooseFormat\("md"\)\}>\s*\.md\s*<\/Button>/);
	assert.doesNotMatch(panel, /styles\.formatOption\b|formatName/);
	assert.doesNotMatch(panel, /transformExportChoose|transformExportOmegaDescription|transformExportMarkdownDescription/);
	assert.match(panel, /<div class=\{styles\.modalActions\}>\s*<Button class=\{styles\.actionButton\} type="button" onClick=\{\(\) => setExportChoiceOpen\(false\)\}>\s*\{props\.t\("cancel"\)\}/);
	assert.match(styles, /dropActive: style\(/);
	assert.match(styles, /modalBackdrop: style\(/);
	assert.match(styles, /...motion\.fade/);
	assert.match(styles, /...motion\.dialog/);
	assert.match(styles, /modal: style\(\{[\s\S]*?gap: 17, padding: 20/);
	assert.match(styles, /modalChoices: style\(\{ display: "grid", gap: 7 \}\)/);
	assert.match(styles, /formatOptions: style\(\{ display: "grid", gridTemplateColumns: "repeat\(2, minmax\(0, 1fr\)\)", gap: 7 \}\)/);
	assert.match(styles, /actionButton: style\(\[button, \{[\s\S]*?fontSize: 12, fontWeight: 600/);
	assert.match(styles, /minHeight: 32, padding: "6px 10px"/);
	assert.match(styles, /top: windowLayout\.titlebarHeight \+ 1, left: 1, bottom: 1/);
	assert.match(styles, /actions: style\(\{ display: "grid", gridTemplateColumns: "repeat\(2, minmax\(0, 1fr\)\)"/);
	assert.equal(ptBr.transformTitle, 'Conversor');
	assert.equal(ptBr.transformExport, 'Export');
	assert.equal(ptBr.transformImport, 'Import');
	assert.equal(en.transformTitle, 'Converter');
	assert.equal(en.transformExport, 'Export');
	assert.equal(en.transformImport, 'Import');
	assert.equal(Object.keys(ptBr).length, Object.keys(en).length);
});

test('native and Markdown transfer commands use single-file dialogs and route by extension', async () => {
	const [controller, markdownRepository, omegaRepository, markdownBackend, omegaBackend, dispatch, electron, commands, app] = await Promise.all([
		source('../../src/app/controller.ts'),
		source('../../src/features/transform-notes/api/markdown.repository.ts'),
		source('../../src/features/transform-notes/api/omega.repository.ts'),
		source('../../../backend/src/notes/markdown.blood'),
		source('../../../backend/src/notes/omega_transfer.blood'),
		source('../../../backend/src/protocol/dispatch.blood'),
		source('../../../app/electron/src/main.ts'),
		source('../../../app/commands.json').then(JSON.parse),
		source('../../src/app/index.tsx'),
	]);
	assert.match(controller, /const exportTransform = async \(format: NoteFileExtension\)/);
	assert.match(controller, /if \(kind !== "text"\) \{\s*return \{ ok: false, error: "TRANSFORM_EXPORT_UNSUPPORTED", format \};/);
	assert.match(controller, /suggestMarkdownFileName\(note\.title\)/);
	assert.match(controller, /suggestOmegaFileName\(note\.title\)/);
	assert.match(controller, /exportNoteOmegaCommand\(vaultId, note\.id, selected\)/);
	assert.match(controller, /filters: \[\{ name: "Ômega Notes", extensions: \["omega"\] \}\]/);
	assert.match(controller, /transformTransferAvailable\(\) \|\| transformNoteKind\(\)/);
	assert.match(controller, /filters: \[\{ name: "Notas e Markdown", extensions: \["omega", "md", "markdown"\] \}\]/);
	assert.match(controller, /if \(transformNoteKind\(\)\) return \{ ok: false, error: "TRANSFORM_IMPORT_UNSUPPORTED", format \};/);
	assert.match(controller, /isOmegaNotePath\(sourcePath\)\s*\? "omega"\s*: isMarkdownNotePath\(sourcePath\) \? "md" : undefined/);
	assert.match(controller, /if \(format === "md"\) await importMarkdownNoteCommand\(vaultId, sourcePath\);\s*else await importOmegaNoteCommand\(vaultId, sourcePath\);/);
	assert.match(controller, /importTransformFromPath/);
	assert.doesNotMatch(controller, /multiple:\s*true/);
	assert.match(app, /pathForFile\(file\)/);
	assert.match(app, /onImportFile=\{\(file\) => \{ void handleDroppedNote\(file\);/);
	assert.match(markdownRepository, /invoke<MarkdownExportResult>\("export_note_markdown", \{ vaultId, noteId, path \}\)/);
	assert.match(markdownRepository, /invoke<MarkdownImportResult>\("import_markdown_note", \{ vaultId, path \}\)/);
	assert.match(omegaRepository, /invoke<OmegaExportResult>\("export_note_omega", \{ vaultId, noteId, path \}\)/);
	assert.match(omegaRepository, /invoke<OmegaImportResult>\("import_omega_note", \{ vaultId, path \}\)/);
	assert.match(markdownBackend, /pub fn export_note_markdown\([\s\S]*?note_id: str,[\s\S]*?path: str,/);
	assert.match(markdownBackend, /pub fn import_markdown_note\([\s\S]*?source_path: str,/);
	assert.match(omegaBackend, /pub fn export_note_omega\([\s\S]*?note_id: str,[\s\S]*?path: str,/);
	assert.match(omegaBackend, /pub fn import_omega_note\([\s\S]*?source_path: str,/);
	assert.match(dispatch, /command == "export_note_markdown"/);
	assert.match(dispatch, /command == "import_markdown_note"/);
	assert.match(dispatch, /command == "export_note_omega"/);
	assert.match(dispatch, /command == "import_omega_note"/);
	assert.match(electron, /case 'dialog_save':[\s\S]*?dialog\.showSaveDialog/);
	for (const command of ['export_note_markdown', 'import_markdown_note', 'export_note_omega', 'import_omega_note']) {
		assert.ok(commands.includes(command), `missing command: ${command}`);
	}
});
