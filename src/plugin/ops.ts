/**
 * 模块间调用入口：避免 plugin/*.ts 互相 import 造成运行时循环依赖。
 * 实现由 bind-ops.ts 在加载主类前填进 impl。
 *
 * 测试若在实例上覆盖同名方法（own property，如 p.getJson = ...），优先走覆盖，
 * 签名与原先类方法一致（不含 plugin 首参）。
 */
export const impl: Record<string, (...args: any[]) => any> = {};

function ownFn(plugin: any, name: string): ((...args: any[]) => any) | undefined {
	if (!plugin || !Object.prototype.hasOwnProperty.call(plugin, name)) return undefined;
	const fn = plugin[name];
	return typeof fn === "function" ? fn : undefined;
}

export function callOp(plugin: any, name: string, ...args: any[]): any {
	const stub = ownFn(plugin, name);
	if (stub) return stub.apply(plugin, args);
	const fn = impl[name];
	if (!fn) throw new Error(`ops.${name} 尚未绑定`);
	return fn(plugin, ...args);
}

export const ops: any = new Proxy(
	{},
	{
		get(_t, prop: string) {
			return (plugin: any, ...args: any[]) => callOp(plugin, prop, ...args);
		},
	}
);
