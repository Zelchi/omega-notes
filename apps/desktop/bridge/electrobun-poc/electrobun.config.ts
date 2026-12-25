import type { ElectrobunConfig } from "electrobun";

export default {
	app: {
		name: "Ômega Notes PoC",
		identifier: "com.omegastudy.app.poc",
		version: "0.8.15",
	},
	build: {
		mainProcess: "bun",
		bun: { entrypoint: "src/bun/index.ts" },
		copy: {
			"src/mainview/index.html": "views/mainview/index.html",
		},
		linux: { bundleCEF: true, defaultRenderer: "cef" },
		win: { bundleCEF: false, defaultRenderer: "native" },
	},
	runtime: { exitOnLastWindowClosed: false },
} satisfies ElectrobunConfig;
