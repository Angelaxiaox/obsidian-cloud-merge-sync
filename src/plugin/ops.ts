/**
 * 模块间调用入口：避免 plugin/*.ts 互相 import 造成运行时循环依赖。
 * 实现由 bind-ops.ts 在加载主类前填进 impl。
 *
 * 测试若在实例上覆盖同名方法（own property，如 p.getJson = ...），优先走覆盖，
 * 签名与原先类方法一致（不含 plugin 首参）。
 *
 * ops 的公开类型来自各模块导出：错误名字、漏传 plugin、参数类型不对都会在编译期失败。
 * 运行时仍是 Proxy；未知名字在调用时抛「尚未绑定」。
 */
import type * as conflict from "./conflict";
import type * as deleteOps from "./delete-ops";
import type * as errors from "./errors";
import type * as events from "./events";
import type * as list from "./list";
import type * as network from "./network";
import type * as persist from "./persist";
import type * as pull from "./pull";
import type * as push from "./push";
import type * as schedule from "./schedule";
import type * as status from "./status";
import type * as tokens from "./tokens";
import type * as update from "./update";

type ModuleFns = typeof conflict &
	typeof deleteOps &
	typeof errors &
	typeof events &
	typeof list &
	typeof network &
	typeof persist &
	typeof pull &
	typeof push &
	typeof schedule &
	typeof status &
	typeof tokens &
	typeof update;

export type OpsName = {
	[K in keyof ModuleFns]: ModuleFns[K] extends (...args: never) => unknown ? K : never;
}[keyof ModuleFns];

export type OpsHub = { [K in OpsName]: ModuleFns[K] };

export const impl: { [K in OpsName]?: ModuleFns[K] } = {};

function ownFn(plugin: any, name: string): ((...args: any[]) => any) | undefined {
	if (!plugin || !Object.prototype.hasOwnProperty.call(plugin, name)) return undefined;
	const fn = plugin[name];
	return typeof fn === "function" ? fn : undefined;
}

export function callOp(plugin: any, name: string, ...args: any[]): any {
	const stub = ownFn(plugin, name);
	if (stub) return stub.apply(plugin, args);
	const fn = impl[name as OpsName];
	if (!fn) throw new Error(`ops.${name} 尚未绑定`);
	return (fn as (...a: any[]) => any)(plugin, ...args);
}

export const ops: OpsHub = new Proxy({} as OpsHub, {
	get(_t, prop: string | symbol) {
		return (plugin: any, ...args: any[]) => callOp(plugin, String(prop), ...args);
	},
});
