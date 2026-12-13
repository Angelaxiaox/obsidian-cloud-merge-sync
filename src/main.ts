import CloudMergeSync from "./cloud-merge-sync";

export default CloudMergeSync;

/* 测试用：导出弹窗，方便脱离 Obsidian 跑一遍渲染 */
export {
	ConflictListModal,
	ConflictCompareModal,
	ConflictResolveModal,
	DeletedModal,
	DeviceTokenModal,
	ChangelogModal,
	BaselineOrphanModal,
} from "./ui";
export { parseConflictHunks } from "./types";
export {
	queueSyncRequest,
	queuedRerunArgs,
	collectBaselineOrphans,
	applyBaselineDecisionState,
	folderDirtyAfterDelete,
	shouldIgnoreNoteEvent,
	mergeInferredDeletes,
	candidateInferredDeletes,
	shouldRunFull,
	isLightSyncTrigger,
	nextFullBackoffMs,
	isSoftWatchHttpStatus,
	isSoftWatchError,
	PATH_STATUS_BATCH,
	PATH_STATUS_ENDPOINT,
	parsePathStatusResponse,
	pathStatusFromManifest,
	folderShouldSkipDelete,
	EMPTY_QUEUED_SYNC,
} from "./sync-logic";
