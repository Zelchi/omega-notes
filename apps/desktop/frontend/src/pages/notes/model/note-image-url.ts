const SAFE_IMAGE_DATA_URL = /^data:image\/(?:png|jpeg|jpg|gif|webp|bmp|avif);base64,[A-Za-z0-9+/=\s]+$/i;

export const isSafeImageDataUrl = (value: string): boolean => SAFE_IMAGE_DATA_URL.test(value);

export const resolveNoteImageSource = (
	key: string,
	vaultId: string,
	desktop: boolean,
): string => {
	if (key.startsWith("data:")) return isSafeImageDataUrl(key) ? key : "";
	if (!key || !desktop || !vaultId) return "";
	return noteImageUrl(vaultId, key);
};

export const noteImageUrl = (
	vaultId: string,
	imageId: string,
): string => {
	const encodedVaultId = encodeURIComponent(vaultId);
	const encodedImageId = encodeURIComponent(imageId);
	return `omega-image://${encodedVaultId}/${encodedImageId}`;
};
