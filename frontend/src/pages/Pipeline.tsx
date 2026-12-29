// The Pipeline (R15, R16): six columns of deal cards. Drag a card to another column to change its
// stage, or within a column to change its place. dnd-kit (core and sortable) handles the drag.
//
// By mouse, a card follows the pointer and the other cards make room (dnd-kit's sortable).
// By keyboard, dnd-kit's keyboard sensor is used: Space picks up, Space drops, Escape cancels. Each
// arrow key moves the card one place or one column on the board itself (keyboardTarget in
// board.ts), so the card is always where the board says, and a screen reader hears where it is now.

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEventHandler,
  type PointerEventHandler,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MeasuringStrategy,
  PointerSensor,
  closestCenter,
  getFirstCollision,
  pointerWithin,
  rectIntersection,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type KeyboardCoordinateGetter,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import { LiveRegion, useAnnouncement } from '@dnd-kit/accessibility';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { api, keys, useMe, type Board, type Deal, type PipelineColumn } from '../api';
import {
  columnId,
  describeLocation,
  findDeal,
  keyboardTarget,
  locate,
  moveCard,
  projectedLocation,
  stageOfColumnId,
  type ArrowKey,
  type Location,
} from '../board';
import {
  STAGE_LABELS,
  formatDate,
  lateLabel,
  money,
  moneyWhole,
  percent,
  todayIso,
  type Stage,
} from '../format';
import { Page, Status } from '../ui/AppShell';
import { DealForm } from './Deals';

const ARROWS: string[] = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

export const SCREEN_READER_INSTRUCTIONS =
  'To move a card, press Space to pick it up. Use the arrow keys to move it between columns and places. Press Space to drop it, or Escape to cancel.';

type Ref<T> = { current: T };
type DragMode = 'pointer' | 'keyboard' | null;

/**
 * The keyboard sensor's arrow keys. Instead of moving the card by an offset, each arrow asks the
 * board where the card goes next and moves it there (`onMove`).
 */
export function makeCoordinateGetter(
  onMove: (dealId: number, key: ArrowKey) => void,
): KeyboardCoordinateGetter {
  return (event, { active }) => {
    if (!ARROWS.includes(event.code)) return undefined;
    event.preventDefault();
    onMove(Number(active), event.code as ArrowKey);
    return undefined;
  };
}

/** What a screen reader hears when a card is picked up, dropped or put back (R15). */
export function makeAnnouncements(
  boardRef: Ref<Board | null>,
  snapshot: Ref<Board | null>,
  mode: Ref<DragMode>,
): Announcements {
  const name = (id: UniqueIdentifier) =>
    findDeal(boardRef.current!, Number(id))?.name ?? 'The card';
  return {
    onDragStart({ active }) {
      const location = locate(boardRef.current!, Number(active.id));
      return location
        ? `Picked up ${name(active.id)}. It is in ${describeLocation(location)}.`
        : undefined;
    },
    onDragOver({ active, over }) {
      // Keyboard moves are announced as each arrow key moves the card.
      if (!over || mode.current === 'keyboard') return undefined;
      const location = projectedLocation(boardRef.current!, Number(active.id), over.id);
      return location ? `${name(active.id)} is now in ${describeLocation(location)}.` : undefined;
    },
    onDragEnd({ active }) {
      const location = locate(boardRef.current!, Number(active.id));
      return location
        ? `${name(active.id)} was dropped in ${describeLocation(location)}.`
        : undefined;
    },
    onDragCancel({ active }) {
      const location = snapshot.current ? locate(snapshot.current, Number(active.id)) : null;
      return location
        ? `Moving was cancelled. ${name(active.id)} is back in ${describeLocation(location)}.`
        : 'Moving was cancelled.';
    },
  };
}

export function PipelinePage() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: keys.pipeline, queryFn: api.pipeline });
  // A move works out the close date and the Late marker from the team's today (R14, R30), so the
  // board waits for the team's time zone.
  const me = useMe();
  const timezone = me.data?.timezone;
  const [board, setBoardState] = useState<Board | null>(null);
  const boardRef = useRef<Board | null>(null);
  const snapshot = useRef<Board | null>(null);
  const original = useRef<Deal | null>(null);
  const lastOverId = useRef<UniqueIdentifier | null>(null);
  const movedToNewColumn = useRef(false);
  const moveSequence = useRef(0);
  const pendingMoves = useRef(0);
  // True when moves overlapped, or a reply could not be shown: fetch the board once they settle.
  const reconcile = useRef(false);
  const mode = useRef<DragMode>(null);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [dragMode, setDragMode] = useState<DragMode>(null);
  const [notice, setNotice] = useState('');
  const [addStage, setAddStage] = useState<Stage | null>(null);
  const { announcement, announce } = useAnnouncement();

  const setBoard = useCallback((next: Board) => {
    boardRef.current = next;
    setBoardState(next);
  }, []);

  // Take the server's board, unless a drag or a save is under way.
  useEffect(() => {
    if (query.data && activeId === null && pendingMoves.current === 0) setBoard(query.data);
  }, [query.data, activeId, setBoard]);

  useEffect(() => {
    requestAnimationFrame(() => {
      movedToNewColumn.current = false;
    });
  }, [board]);

  // Keep a card moved by keyboard in view.
  useEffect(() => {
    if (dragMode === 'keyboard' && activeId !== null) {
      document
        .querySelector(`[data-deal-id="${activeId}"]`)
        ?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [board, dragMode, activeId]);

  const moveByKey = useCallback(
    (dealId: number, key: ArrowKey) => {
      const current = boardRef.current;
      if (!current || !timezone) return;
      const target = keyboardTarget(current, dealId, key);
      const name = findDeal(current, dealId)?.name ?? 'The card';
      if (!target) {
        const here = locate(current, dealId);
        if (here) announce(`${name} is already at the edge. It is in ${describeLocation(here)}.`);
        return;
      }
      const next = moveCard(current, dealId, target.stage, target.index, {
        today: todayIso(timezone),
        original: original.current!,
      });
      setBoard(next);
      announce(`${name} is now in ${describeLocation(locate(next, dealId)!)}.`);
    },
    [announce, setBoard, timezone],
  );

  // The getter and the announcements read the board through refs, so they are built when dnd-kit
  // calls them (in its handlers and effects), never during render.
  const coordinateGetter = useCallback<KeyboardCoordinateGetter>(
    (event, args) => makeCoordinateGetter(moveByKey)(event, args),
    [moveByKey],
  );
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter }),
  );
  const announcements = useMemo<Announcements>(() => {
    const say = () => makeAnnouncements(boardRef, snapshot, mode);
    return {
      onDragStart: (event) => say().onDragStart(event),
      onDragOver: (event) => say().onDragOver(event),
      onDragEnd: (event) => say().onDragEnd(event),
      onDragCancel: (event) => say().onDragCancel(event),
    };
  }, []);

  // By mouse: over a column with cards, aim at its closest card; otherwise the column itself.
  // By keyboard: the card stays over itself, because the arrow keys move it on the board.
  const collisionDetection: CollisionDetection = useCallback(
    (args) => {
      if (mode.current === 'keyboard') return [{ id: args.active.id }];
      const pointerHits = pointerWithin(args);
      const hits = pointerHits.length > 0 ? pointerHits : rectIntersection(args);
      let overId = getFirstCollision(hits, 'id');
      if (overId != null) {
        const stage = stageOfColumnId(overId);
        const current = boardRef.current;
        if (stage && current) {
          const ids = current.columns
            .find((column) => column.stage === stage)!
            .deals.map((deal) => deal.id);
          if (ids.length > 0) {
            const closest = closestCenter({
              ...args,
              droppableContainers: args.droppableContainers.filter(
                (container) => container.id !== overId && ids.includes(Number(container.id)),
              ),
            });
            overId = getFirstCollision(closest, 'id') ?? overId;
          }
        }
        lastOverId.current = overId;
        return [{ id: overId }];
      }
      if (movedToNewColumn.current) lastOverId.current = activeId;
      return lastOverId.current != null ? [{ id: lastOverId.current }] : [];
    },
    [activeId],
  );

  function onDragStart({ active, activatorEvent }: DragStartEvent) {
    const current = boardRef.current!;
    snapshot.current = current;
    original.current = findDeal(current, Number(active.id));
    mode.current = activatorEvent instanceof KeyboardEvent ? 'keyboard' : 'pointer';
    setDragMode(mode.current);
    setNotice('');
    setActiveId(Number(active.id));
  }

  function onDragOver({ active, over }: DragOverEvent) {
    const current = boardRef.current;
    if (!over || !current || !timezone || mode.current === 'keyboard') return;
    const from = locate(current, Number(active.id));
    const below =
      !!active.rect.current.translated &&
      active.rect.current.translated.top > over.rect.top + over.rect.height;
    const target = projectedLocation(current, Number(active.id), over.id, below);
    if (!from || !target || target.stage === from.stage) return;
    // Into another column: move the card there now, so the totals change at once (R16).
    movedToNewColumn.current = true;
    setBoard(
      moveCard(current, Number(active.id), target.stage, target.index, {
        today: todayIso(timezone),
        original: original.current!,
      }),
    );
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    const dealId = Number(active.id);
    let current = boardRef.current!;
    if (over && timezone && mode.current === 'pointer') {
      const target = projectedLocation(current, dealId, over.id);
      const from = locate(current, dealId);
      if (target && from && target.stage === from.stage && target.index !== from.index) {
        current = moveCard(current, dealId, target.stage, target.index, {
          today: todayIso(timezone),
          original: original.current!,
        });
        setBoard(current);
      }
    }
    finishDrag();
    const final = locate(current, dealId)!;
    const start = snapshot.current ? locate(snapshot.current, dealId) : null;
    if (!start || (start.stage === final.stage && start.index === final.index)) return;
    void save(dealId, final, snapshot.current!);
  }

  function onDragCancel() {
    if (snapshot.current) setBoard(snapshot.current);
    finishDrag();
  }

  function finishDrag() {
    announce('');
    mode.current = null;
    setDragMode(null);
    setActiveId(null);
  }

  /**
   * Send the move. The reply to the latest move replaces our board; if the server refuses, the
   * board goes back. A reply never replaces the board during a drag, and a reply to an older move
   * is ignored. When moves overlapped, the board is fetched once they have all settled, so it ends
   * up as the server has it (4.9).
   */
  async function save(dealId: number, location: Location, before: Board) {
    const sequence = ++moveSequence.current;
    pendingMoves.current += 1;
    if (pendingMoves.current > 1) reconcile.current = true;
    const latest = () => sequence === moveSequence.current;
    const dragging = () => mode.current !== null;
    try {
      const result = await api.move({
        deal_id: dealId,
        stage: location.stage,
        position: location.index,
      });
      if (latest()) {
        // The board effect takes this after a drag that ends without a move.
        queryClient.setQueryData(keys.pipeline, result);
        if (!dragging()) setBoard(result);
      }
      // The deals list, the dashboard and the timelines change too.
      await queryClient.invalidateQueries({ predicate: (item) => item.queryKey[0] !== 'pipeline' });
    } catch {
      setNotice('The move did not save. The card is back where it was.');
      if (latest() && !dragging() && !reconcile.current) setBoard(before);
      else reconcile.current = true;
    } finally {
      pendingMoves.current -= 1;
      if (pendingMoves.current === 0 && reconcile.current) {
        reconcile.current = false;
        try {
          const fresh = await queryClient.fetchQuery({
            queryKey: keys.pipeline,
            queryFn: api.pipeline,
            staleTime: 0,
          });
          // During a drag the board effect takes it when the drag ends.
          if (!dragging() && pendingMoves.current === 0) setBoard(fresh);
        } catch {
          // The notice is showing. The next load of the board shows the server's board.
        }
      }
    }
  }

  const activeDeal = activeId !== null && board ? findDeal(board, activeId) : null;

  return (
    <Page title="Pipeline">
      <Status
        loading={(query.isPending && !board) || me.isPending}
        error={query.error ?? (timezone ? null : me.error)}
      />
      {board && timezone && (
        <>
          <section className="panel totals" aria-label="Open deals, New to Negotiation">
            <div>
              <div className="lbl">Open deals</div>
              <div className="big">{board.open_totals.count}</div>
            </div>
            <div>
              <div className="lbl">Open value, USD</div>
              <div className="big">{moneyWhole(board.open_totals.value_cents)}</div>
            </div>
            <div>
              <div className="lbl">Expected revenue, USD</div>
              <div className="big">{moneyWhole(board.open_totals.expected_revenue_cents)}</div>
            </div>
          </section>
          {notice && (
            <div className="notice" role="alert">
              <span>{notice}</span>
              <button type="button" className="btn btn-quiet" onClick={() => setNotice('')}>
                Dismiss
              </button>
            </div>
          )}
          <DndContext
            sensors={sensors}
            collisionDetection={collisionDetection}
            measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
            accessibility={{
              announcements,
              screenReaderInstructions: { draggable: SCREEN_READER_INSTRUCTIONS },
            }}
            onDragStart={onDragStart}
            onDragOver={onDragOver}
            onDragEnd={onDragEnd}
            onDragCancel={onDragCancel}
          >
            <div className="lanes">
              {board.columns.map((column) => (
                <BoardColumn
                  key={column.stage}
                  column={column}
                  onAdd={() => setAddStage(column.stage)}
                  keyboardDrag={dragMode === 'keyboard'}
                />
              ))}
            </div>
            {/* By keyboard the card moves in place, so only a mouse drag shows the floating card. */}
            <DragOverlay>
              {activeDeal && dragMode === 'pointer' ? <CardBody deal={activeDeal} overlay /> : null}
            </DragOverlay>
          </DndContext>
          <LiveRegion id="pipeline-moves" announcement={announcement} ariaLiveType="assertive" />
        </>
      )}
      <DealForm
        open={addStage !== null}
        deal={null}
        fixedStage={addStage ?? undefined}
        onClose={() => setAddStage(null)}
      />
    </Page>
  );
}

export function BoardColumn({
  column,
  onAdd,
  keyboardDrag = false,
}: {
  column: PipelineColumn;
  onAdd: () => void;
  keyboardDrag?: boolean;
}) {
  const label = STAGE_LABELS[column.stage];
  const { setNodeRef, isOver } = useDroppable({
    id: columnId(column.stage),
    data: { type: 'column', stage: column.stage },
  });
  const ids = column.deals.map((deal) => deal.id);
  const headingId = `lane-${column.stage}`;
  return (
    <section className="lane" aria-labelledby={headingId}>
      <h2 className="lane-h" id={headingId}>
        <span className={`pill pill-${column.stage}`}>{label}</span>{' '}
        <span className="cnt">
          {column.totals.count}{' '}
          <span className="visually-hidden">{column.totals.count === 1 ? 'deal' : 'deals'}</span>
        </span>
      </h2>
      <div className="lane-v">
        <span className="visually-hidden">Value</span> {money(column.totals.value_cents)}
      </div>
      <div className="lane-e">Expected {money(column.totals.expected_revenue_cents)}</div>
      <button
        type="button"
        className="add-in-lane"
        onClick={onAdd}
        aria-label={`Add deal to ${label}`}
      >
        + Add deal
      </button>
      <SortableContext id={column.stage} items={ids} strategy={verticalListSortingStrategy}>
        <ul
          ref={setNodeRef}
          className={`lane-cards${isOver ? ' is-over' : ''}`}
          aria-label={`${label} deals`}
        >
          {column.deals.length === 0 && <li className="lane-empty">No deals in this stage.</li>}
          {column.deals.map((deal) => (
            <DealCard key={deal.id} deal={deal} keyboardDrag={keyboardDrag} />
          ))}
        </ul>
      </SortableContext>
    </section>
  );
}

function DealCard({ deal, keyboardDrag }: { deal: Deal; keyboardDrag: boolean }) {
  const {
    setNodeRef,
    setActivatorNodeRef,
    attributes,
    listeners,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: deal.id,
    data: { type: 'card', stage: deal.stage },
    attributes: { roleDescription: 'movable card' },
  });
  return (
    <li
      ref={setNodeRef}
      className={`card${isDragging ? (keyboardDrag ? ' is-lifted' : ' is-dragging') : ''}`}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      // Drag by mouse anywhere on the card; the keyboard uses the Move button.
      onPointerDown={listeners?.onPointerDown as PointerEventHandler<HTMLLIElement> | undefined}
      data-deal-id={deal.id}
    >
      <CardBody
        deal={deal}
        grip={
          <button
            ref={setActivatorNodeRef}
            type="button"
            className="grip"
            {...attributes}
            onKeyDown={listeners?.onKeyDown as KeyboardEventHandler<HTMLButtonElement> | undefined}
            aria-label={`Move ${deal.name}`}
          >
            <GripIcon />
          </button>
        }
      />
    </li>
  );
}

function CardBody({ deal, grip, overlay }: { deal: Deal; grip?: ReactNode; overlay?: boolean }) {
  const body = (
    <>
      <div className="card-top">
        <Link to={`/deals/${deal.id}`} draggable={false} tabIndex={overlay ? -1 : undefined}>
          {deal.name}
        </Link>
        {grip}
      </div>
      <div className="org">{deal.organization_name ?? 'No organization'}</div>
      <div className="val">
        <b>{money(deal.value_cents)}</b>
        <span className="prob">{percent(deal.probability)}</span>
      </div>
      <div className="when">{formatDate(deal.close_date)}</div>
      {deal.is_late && <div className="late">{lateLabel(deal.days_late)}</div>}
    </>
  );
  if (overlay) {
    return (
      <div className="card is-overlay" aria-hidden="true">
        {body}
      </div>
    );
  }
  return body;
}

function GripIcon() {
  return (
    <svg viewBox="0 0 14 14" aria-hidden="true" focusable="false">
      {[3, 7, 11].map((y) =>
        [4.5, 9.5].map((x) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="1.3" fill="currentColor" />
        )),
      )}
    </svg>
  );
}
