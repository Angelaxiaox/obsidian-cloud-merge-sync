/** 按行做 LCS 对齐，返回左右两列该显示什么 */
export function alignLines(
	a: string[],
	b: string[]
): { l: string | null; r: string | null; kind: "eq" | "del" | "add" }[] {
	const n = a.length;
	const m = b.length;
	const W = m + 1;
	const dp = new Int32Array((n + 1) * W);
	for (let i = n - 1; i >= 0; i--) {
		for (let j = m - 1; j >= 0; j--) {
			dp[i * W + j] =
				a[i] === b[j]
					? dp[(i + 1) * W + j + 1] + 1
					: Math.max(dp[(i + 1) * W + j], dp[i * W + j + 1]);
		}
	}
	const out: { l: string | null; r: string | null; kind: "eq" | "del" | "add" }[] = [];
	let i = 0;
	let j = 0;
	while (i < n && j < m) {
		if (a[i] === b[j]) {
			out.push({ l: a[i], r: b[j], kind: "eq" });
			i++;
			j++;
		} else if (dp[(i + 1) * W + j] >= dp[i * W + j + 1]) {
			out.push({ l: a[i], r: null, kind: "del" });
			i++;
		} else {
			out.push({ l: null, r: b[j], kind: "add" });
			j++;
		}
	}
	while (i < n) out.push({ l: a[i++], r: null, kind: "del" });
	while (j < m) out.push({ l: null, r: b[j++], kind: "add" });
	return out;
}

export function decodeText(buf: ArrayBuffer): { ok: boolean; text: string } {
	const bytes = new Uint8Array(buf);
	const n = Math.min(bytes.length, 8192);
	for (let i = 0; i < n; i++) {
		if (bytes[i] === 0) return { ok: false, text: "" };
	}
	try {
		return { ok: true, text: new TextDecoder("utf-8", { fatal: true }).decode(bytes) };
	} catch {
		return { ok: false, text: "" };
	}
}
