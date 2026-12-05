export const currentDateKey = (now: Date = new Date()) => {
	return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

export const daysUntilDueDate = (value: string, now: Date = new Date()) => {
	const today = Date.parse(`${currentDateKey(now)}T00:00:00.000Z`);
	const dueDate = Date.parse(`${value}T00:00:00.000Z`);
	return Math.round((dueDate - today) / 86_400_000);
};
