import type CloudMergeSync from "../cloud-merge-sync";

export function schedulePersist(plugin: CloudMergeSync) : void {
	if (plugin.persistTimer !== null) return;
	plugin.persistTimer = globalThis.setTimeout(() => {
		plugin.persistTimer = null;
		void plugin.persist();
	}, 500);
}

export function queuePath(plugin: CloudMergeSync) : string {
	return `${plugin.pluginDir()}/sync-queue.json`;
}

export function scheduleQueuePersist(plugin: CloudMergeSync) : void {
	if (plugin.queuePersistTimer !== null) return;
	plugin.queuePersistTimer = globalThis.setTimeout(() => {
		plugin.queuePersistTimer = null;
		void plugin.persistQueue().catch(() => undefined);
	}, 1000);
}

export function dataPath(plugin: CloudMergeSync) : string {
	return `${plugin.pluginDir()}/data.json`;
}
