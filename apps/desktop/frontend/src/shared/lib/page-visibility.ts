export const isPageHidden = (): boolean =>
	typeof document !== "undefined" && document.hidden === true;

export const onPageVisibilityChange = (listener: (hidden: boolean) => void): (() => void) => {
	if (typeof document === "undefined" || typeof document.addEventListener !== "function") return () => {};
	const handle = () => listener(isPageHidden());
	document.addEventListener("visibilitychange", handle);
	return () => document.removeEventListener("visibilitychange", handle);
};
