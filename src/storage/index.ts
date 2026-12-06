// Единственная точка входа к данным. Остальной код базу напрямую не трогает.
export {
  createNote,
  getNote,
  listNotes,
  countNotes,
  updateNote,
  deleteNote,
  restoreNote,
  markReviewed,
  unmarkReviewed,
  watchNotes,
  watchNote,
  isUnreviewed,
} from './notes'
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
  watchCardStats,
} from './links'
export type { CardOfNote, CardFeedEntry, CardStats, RelatedCard } from './links'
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
export type { ExportFile, ParsedExport, ParseResult, ImportReport } from './backup'
export { deleteAllData } from './wipe'
export { eventAt, formatMinute, describeEvent, MONTHS_OF } from './time'
export {
  minuteEvent,
  dayEvent,
  monthEvent,
  seasonEvent,
  yearEvent,
  rangeEvent,
  isValidEvent,
} from './fuzzyTime'
export type { Season } from './fuzzyTime'
export { seedNotes, removeSeededNotes, generateNotes, seedDemoExamples, SEED_TAG } from './seed'
export type {
  Note,
  NotePatch,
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
