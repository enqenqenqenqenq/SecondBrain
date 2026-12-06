// Единственная точка входа к данным. Остальной код базу напрямую не трогает.
export {
  createNote,
  getNote,
  listNotes,
  countNotes,
  updateNote,
  deleteNote,
  restoreNote,
  archiveNote,
  unarchiveNote,
  listDeletedNotes,
  watchDeletedNotes,
  permanentlyDeleteNote,
  emptyTrash,
  TRASH_RETENTION_DAYS,
  markReviewed,
  unmarkReviewed,
  toggleNoteDone,
  toggleChecklistItem,
  watchNotes,
  watchNote,
  isUnreviewed,
} from './notes'
export type { CreateNoteOptions } from './notes'
export {
  createCard,
  getCard,
  listCards,
  updateCard,
  deleteCard,
  restoreCard,
  watchCards,
  watchCard,
  isValidBirthday,
} from './cards'
export { mergeCards } from './cardMerge'
export {
  linkNote,
  unlinkNote,
  listCardsOfNote,
  listNotesOfCard,
  listCardFeed,
  listRelatedCards,
  listAllNoteCards,
  countNotesOfCard,
  cardStats,
  watchCardsOfNote,
  watchNotesOfCard,
  watchCardFeed,
  watchRelatedCards,
  watchAllNoteCards,
  watchAllNoteLinks,
  watchCardStats,
} from './links'
export type { CardOfNote, CardFeedEntry, CardStats, RelatedCard } from './links'
export { diagnoseDatabase, repairDatabase, purgeOldTombstones } from './dbHealth'
export type { DbHealthReport, DbRepairResult, TombstonePurgeResult } from './dbHealth'
export {
  listConflictCopies,
  watchConflictCopies,
  resolveConflict,
  mergeConflictNotes,
} from './conflicts'
export type { ConflictChoice } from './conflicts'
export { completeNote } from './complete'
export type { CompleteInput, CompleteLink, CompleteResult } from './complete'
export {
  exportData,
  serializeExport,
  exportText,
  parseExport,
  importData,
  readRemoteNote,
  readRemoteCard,
  readRemoteLink,
  EXPORT_FORMAT,
  EXPORT_VERSION,
} from './backup'
export type { ExportFile, ExportOptions, ParsedExport, ParseResult, ImportReport } from './backup'
export { deleteAllData } from './wipe'
export { eventAt, formatMinute, describeEvent, MONTHS_OF } from './time'
export {
  minuteEvent,
  dayEvent,
  monthEvent,
  seasonEvent,
  yearEvent,
  rangeEvent,
  spanEvent,
  daySpanEvent,
  advanceRepeatEvent,
  isValidEvent,
} from './fuzzyTime'
export type { Season } from './fuzzyTime'
export { seedNotes, removeSeededNotes, generateNotes, seedDemoExamples, SEED_TAG } from './seed'
export type {
  Note,
  NoteAttachment,
  NoteKind,
  NotePriority,
  NoteColor,
  RepeatRule,
  NotePatch,
  ChecklistItem,
  EventTime,
  Precision,
  ListOptions,
  Card,
  CardKind,
  CardPatch,
  NewCard,
  Birthday,
  Fact,
  Link,
  LinkRole,
} from './types'
