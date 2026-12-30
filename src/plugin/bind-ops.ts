import { impl } from "./ops";
import * as conflict from "./conflict";
import * as deleteOps from "./delete-ops";
import * as errors from "./errors";
import * as events from "./events";
import * as list from "./list";
import * as network from "./network";
import * as persist from "./persist";
import * as pull from "./pull";
import * as push from "./push";
import * as schedule from "./schedule";
import * as status from "./status";
import * as tokens from "./tokens";
import * as update from "./update";

let bound = false;

/** 把各模块导出填进 ops.impl。只在加载时调用一次。须与 ops.ts 的 ModuleFns 列表保持同步。 */
export function bindOps(): void {
	if (bound) return;
	bound = true;
	Object.assign(
		impl,
		conflict,
		deleteOps,
		errors,
		events,
		list,
		network,
		persist,
		pull,
		push,
		schedule,
		status,
		tokens,
		update
	);
}

bindOps();
