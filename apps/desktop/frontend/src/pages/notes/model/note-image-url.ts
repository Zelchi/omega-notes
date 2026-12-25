import { getElectrobunImageBaseUrl, isElectrobunRuntime } from "../../../shared/lib/desktop";

type ImageUrlRuntime = "electron" | "electrobun";

export const resolveNoteImageSource = (
	key: string,
	vaultId: string,
	desktop: boolean,
	runtime?: ImageUrlRuntime,
): string => {
	if (key.startsWith("data:")) return key;
	if (!key || !desktop || !vaultId) return "";
	return noteImageUrl(vaultId, key, runtime);
};

export const noteImageUrl = (
	vaultId: string,
	imageId: string,
	runtime: ImageUrlRuntime = isElectrobunRuntime() ? "electrobun" : "electron",
): string => {
	const encodedVaultId = encodeURIComponent(vaultId);
	const encodedImageId = encodeURIComponent(imageId);
	return runtime === "electrobun"
		? `${getElectrobunImageBaseUrl()}/${encodedVaultId}/${encodedImageId}`
		: `omega-image://${encodedVaultId}/${encodedImageId}`;
};
