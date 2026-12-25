import type { ElectrobunConfig } from "electrobun";

export default {
	app: {
		name: "Ômega Notes",
		identifier: "com.omegastudy.app",
		version: "0.8.15",
		description: "Um espaço local para guardar e organizar seus estudos",
	},
	build: {
		mainProcess: "bun",
		bun: {
			entrypoint: "src/bun/index.ts",
		},
		copy: {
			".electrobun-assets/views/**": "views",
			".electrobun-assets/bin/**": "bin",
			".electrobun-assets/icons/**": "icons",
		},
		watchIgnore: [".electrobun-assets/**", "build/**", "artifacts/**"],
		mac: {
			bundleCEF: false,
		},
		linux: {
			bundleCEF: true,
			defaultRenderer: "cef",
			icon: ".electrobun-assets/icons/icon.png",
			chromiumFlags: {
				"disable-gpu": false,
				"ignore-gpu-blocklist": true,
				"enable-gpu-rasterization": true,
				"enable-zero-copy": true,
			},
		},
		win: {
			bundleCEF: false,
			defaultRenderer: "native",
			icon: ".electrobun-assets/icons/icon.ico",
		},
	},
	runtime: {
		exitOnLastWindowClosed: false,
	},
} satisfies ElectrobunConfig;
