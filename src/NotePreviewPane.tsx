import { splitMentions } from './mentions'
import { isNoteDone, isTaskLike, NOTE_KIND_LABELS } from './planning'
import { parseRichBlocks, resolveNoteLink, tokenizeInline } from './richText'
import {
  archiveNote,
  describeEvent,
  toggleChecklistItem,
  toggleNoteDone,
  unarchiveNote,
  updateNote,
} from './storage'
import type { CardOfNote, Note } from './storage'
import { noteTags } from './tags'
import { Icon } from './Icons'
import './NotePreviewPane.css'

function PreviewInline({
  text,
  linked,
  allNotes,
  excludeId,
  onSelectNote,
}: {
  text: string
  linked: CardOfNote[]
  allNotes: Note[]
  excludeId: string
  onSelectNote: (id: string) => void
}) {
  return (
    <>
      {splitMentions(
        text,
        linked.map((l) => ({ id: l.card.id, name: l.card.name })),
      ).map((part, i) =>
        part.cardId ? (
          <a key={i} className="mention" href={`#/card/${encodeURIComponent(part.cardId)}`}>
            {part.text}
          </a>
        ) : (
          tokenizeInline(part.text).map((tok, j) => {
            const k = `${i}-${j}`
            if (tok.kind === 'bold') return <strong key={k}>{tok.text}</strong>
            if (tok.kind === 'italic') return <em key={k}>{tok.text}</em>
            if (tok.kind === 'url' || tok.kind === 'mdLink') {
              return (
                <a
                  key={k}
                  className="note-inline-link"
                  href={tok.href}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {tok.text}
                </a>
              )
            }
            if (tok.kind === 'noteLink') {
              const target = resolveNoteLink(tok.target, allNotes, excludeId)
              return target ? (
                <button
                  key={k}
                  type="button"
                  className="preview-wikilink"
                  onClick={() => onSelectNote(target.id)}
                >
                  [[{tok.target}]]
                </button>
              ) : (
                `[[${tok.target}]]`
              )
            }
            return tok.text
          })
        ),
      )}
    </>
  )
}

export default function NotePreviewPane({
  note,
  allNotes,
  linked,
  now,
  onSelectNote,
  onClose,
}: {
  note: Note
  allNotes: Note[]
  linked: CardOfNote[]
  now: Date
  onSelectNote: (id: string) => void
  onClose: () => void
}) {
  const blocks = parseRichBlocks(note.text)
  const tags = noteTags(note)
  const taskLike = isTaskLike(note)
  const done = isNoteDone(note)

  return (
    <aside className="note-preview-pane" aria-label="Предпросмотр записи">
      <div className="preview-head">
        <span className="preview-kind">
          {note.kind && note.kind !== 'note' ? NOTE_KIND_LABELS[note.kind] : 'Запись'}
        </span>
        <div className="preview-head-actions">
          <a className="preview-open-link" href={`#/note/${encodeURIComponent(note.id)}`}>
            Открыть полностью ›
          </a>
          <button
            type="button"
            className="preview-close"
            aria-label="Закрыть предпросмотр"
            onClick={onClose}
          >
            ×
          </button>
        </div>
      </div>

      {note.title && <h2 className="preview-title">{note.title}</h2>}

      <p className="preview-date">{describeEvent(note.event, now)}</p>

      <div className={done ? 'preview-body is-done' : 'preview-body'}>
        {blocks.map((block, idx) => {
          if (block.kind === 'quote') {
            return (
              <blockquote key={idx} className="note-quote">
                <PreviewInline
                  text={block.text}
                  linked={linked}
                  allNotes={allNotes}
                  excludeId={note.id}
                  onSelectNote={onSelectNote}
                />
              </blockquote>
            )
          }
          if (block.kind === 'list') {
            return (
              <ul key={idx} className="note-rich-list">
                {block.items.map((item, j) => (
                  <li key={j}>
                    <PreviewInline
                      text={item}
                      linked={linked}
                      allNotes={allNotes}
                      excludeId={note.id}
                      onSelectNote={onSelectNote}
                    />
                  </li>
                ))}
              </ul>
            )
          }
          return (
            <p key={idx} className="note-rich-para">
              <PreviewInline
                text={block.text}
                linked={linked}
                allNotes={allNotes}
                excludeId={note.id}
                onSelectNote={onSelectNote}
              />
            </p>
          )
        })}
      </div>

      {note.checklist && note.checklist.length > 0 && (
        <ul className="preview-checklist">
          {note.checklist.map((item) => (
            <li key={item.id}>
              <label className={item.done ? 'note-check-item done' : 'note-check-item'}>
                <input
                  type="checkbox"
                  checked={item.done}
                  onChange={() => void toggleChecklistItem(note.id, item.id)}
                />
                <span>{item.text}</span>
              </label>
            </li>
          ))}
        </ul>
      )}

      {(linked.length > 0 || tags.length > 0) && (
        <div className="preview-chips">
          {linked.map((l) => (
            <a
              key={l.card.id}
              className={`row-card-chip ${l.card.kind}`}
              href={`#/card/${encodeURIComponent(l.card.id)}`}
            >
              {l.card.name}
            </a>
          ))}
          {tags.map((t) => (
            <span key={t} className="tag-pill">
              #{t}
            </span>
          ))}
        </div>
      )}

      <div className="preview-tools">
        {taskLike && (
          <button type="button" className="note-tool" onClick={() => void toggleNoteDone(note.id)}>
            {done ? '✓ Выполнено' : 'Отметить выполненной'}
          </button>
        )}
        <button
          type="button"
          className={note.pinned ? 'note-tool active' : 'note-tool'}
          onClick={() => void updateNote(note.id, { pinned: !note.pinned })}
        >
          <Icon name="pin" size={14} /> {note.pinned ? 'Закреплено' : 'Закрепить'}
        </button>
        <button
          type="button"
          className="note-tool"
          onClick={() =>
            void (typeof note.archivedAt === 'number'
              ? unarchiveNote(note.id)
              : archiveNote(note.id))
          }
        >
          {typeof note.archivedAt === 'number' ? 'Из архива' : 'В архив'}
        </button>
      </div>
    </aside>
  )
}
