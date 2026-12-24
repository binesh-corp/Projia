export const pc = (n: number) => n.toFixed(2) + "%";
export const px = (n: number) => Math.round(n) + "px";
export const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
export const initials = (name: string) =>
  name
    .split(" ")
    .map((x) => x[0])
    .join("");
