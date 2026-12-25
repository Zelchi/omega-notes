import { getElectrobunImageBaseUrl } from "../../../shared/lib/desktop";

export const resolveNoteImageSource = (
	key: string,
	vaultId: string,
	desktop: boolean,
): string => {
	if (key.startsWith("data:")) return key;
	if (!key || !desktop || !vaultId) return "";
	return noteImageUrl(vaultId, key);
};

export const noteImageUrl = (
	vaultId: string,
	imageId: string,
): string => {
	const encodedVaultId = encodeURIComponent(vaultId);
	const encodedImageId = encodeURIComponent(imageId);
	return `${getElectrobunImageBaseUrl()}/${encodedVaultId}/${encodedImageId}`;
};
