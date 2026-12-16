/**
 * Type declarations of `@link-foundation/ui-links` (see README.md).
 */
export * from './deep.js';

// Constants (doublets-web's numbers)

/** The empty reference: no link. */
export const NULL: 0;
/** Matches any value in a query. */
export const ANY: 4294967292;
/** Returned by an `each` handler to go on. */
export const CONTINUE: 4294967295;
/** Returned by an `each` handler to stop. */
export const BREAK: 4294967294;
export const SKIP: 4294967293;
export const ITSELF: 4294967291;
export const ERROR: 4294967290;
/** The largest address a link can have. */
export const MAX_ADDRESS: 4294967289;
/** Shaped like doublets-web's `LinksConstants`. */
export const constants: Readonly<{
  _null: number;
  any: number;
  _continue: number;
  _break: number;
  skip: number;
  itself: number;
  error: number;
  index_part: number;
  source_part: number;
  target_part: number;
}>;

// The storage interface

/** Public ids may be numeric, named, or structurally addressed with pairAddress. */
export type LinkAddress = number | string;

/** A link in the form `(id: from_id to_id)`. */
export interface Link<A extends LinkAddress = number> {
  readonly id: A;
  readonly from_id: A | 0;
  readonly to_id: A | 0;
}

type QueryPart<A extends LinkAddress> = A | typeof ANY | 0 | '*' | null;
/** An object, an ordered restriction, or a request for all links. */
export type LinksQuery<A extends LinkAddress = number> =
  | { id?: QueryPart<A>; from_id?: QueryPart<A>; to_id?: QueryPart<A> }
  | (QueryPart<A> | undefined)[]
  | null
  | undefined;

/** The public doublet storage interface. */
export interface LinksStorage<A extends LinkAddress = number> {
  constants?: typeof constants;
  namedAddresses?: boolean;
  /** Allocate a numeric address for an empty link. */
  create(): number;
  update(id: A, source: A | 0, target: A | 0): A;
  /** No cascade: see `withCascade`. */
  delete(id: A): A;
  count(query?: LinksQuery<A>): number;
  /** `CONTINUE`, or `BREAK` when the handler returned `BREAK`. */
  each(handler: (link: Link<A>) => number, query?: LinksQuery<A>): number;
  /** Create the link at that free address (optional). */
  createAt?(id: A): A;
}

export interface NamedLinksStorage extends LinksStorage<LinkAddress> {
  namedAddresses: true;
  createAt<A extends LinkAddress>(id: A): A;
}

/** A write and its result: `before` is null for a create, `after` for a delete. */
export interface Change<A extends LinkAddress = number> {
  readonly before: Link<A> | null;
  readonly after: Link<A> | null;
}

export type LinksErrorCode =
  | 'not-found'
  | 'forbidden'
  | 'bad-request'
  | 'limit'
  | 'bad-reference'
  | 'exists'
  | 'bad-reply'
  | 'remote'
  | 'offline'
  | 'closed'
  | (string & {});

export class LinksError extends Error {
  constructor(code: LinksErrorCode, message: string);
  code: LinksErrorCode;
}

export function notFound(id: LinkAddress): LinksError;
export function normalizeQuery<A extends LinkAddress = number>(
  query?: LinksQuery<A>
): {
  id: A | 0 | typeof ANY;
  from_id: A | 0 | typeof ANY;
  to_id: A | 0 | typeof ANY;
};
export function matches<A extends LinkAddress>(
  link: Link<A>,
  query: ReturnType<typeof normalizeQuery<A>>
): boolean;
export function linkOf<A extends LinkAddress>(
  id: A,
  source: A | 0,
  target: A | 0
): Link<A>;
export function isAddress(id: unknown): id is LinkAddress;
export function pairAddress(source: LinkAddress, target: LinkAddress): string;
export function checkParts(source: LinkAddress, target: LinkAddress): void;
/** Every link that matches `query`, by address. */
export function allLinks<A extends LinkAddress>(
  links: LinksStorage<A>,
  query?: LinksQuery<A>
): Link<A>[];
export function getLink<A extends LinkAddress>(
  links: LinksStorage<A>,
  id: A
): Link<A> | null;
export function exists<A extends LinkAddress>(
  links: LinksStorage<A>,
  id: A
): boolean;
/** The first link `(source target)` by address. */
export function search<A extends LinkAddress>(
  links: LinksStorage<A>,
  source: A | 0,
  target: A | 0
): Link<A> | null;
/** Make sure the link at `id` exists; whether it created it. */
export function ensureCreated<A extends LinkAddress>(
  links: LinksStorage<A>,
  id: A
): boolean;
/** A decorator: every method `methods` does not replace is forwarded. */
export function decorate<T extends LinksStorage<LinkAddress>>(
  inner: T,
  methods: Partial<T> & Record<string, unknown>
): T & { inner: T };

// Storages

export function createMemoryLinks(): NamedLinksStorage;

/** The database shape of `node:sqlite`'s `DatabaseSync` and better-sqlite3. */
export interface SqlDatabase {
  exec(sql: string): unknown;
  prepare(sql: string): {
    run(...params: unknown[]): unknown;
    get(...params: unknown[]): unknown;
    all(...params: unknown[]): unknown[];
  };
}
export function createSqlLinks(
  db: SqlDatabase,
  options?: { table?: string }
): NamedLinksStorage;

export function fromDoubletsWeb(
  module: { Link: new (id: number, source: number, target: number) => any },
  united: any,
  options: { namedAddresses: true }
): NamedLinksStorage & { united: any };
export function fromDoubletsWeb(
  module: { Link: new (id: number, source: number, target: number) => any },
  united: any
): LinksStorage & { united: any };
export function openDoubletsWebLinks(
  load: (() => Promise<any>) | undefined,
  options: { namedAddresses: true }
): Promise<NamedLinksStorage & { united: any }>;
export function openDoubletsWebLinks(
  load?: () => Promise<any>
): Promise<LinksStorage & { united: any }>;

// Decorators

export function observe<S extends LinksStorage<LinkAddress>>(
  links: S,
  listener: (change: Change<ReturnType<S['delete']>>) => void
): S;
/** `id` and every link that uses it, transitively. */
export function dependentsOf<A extends LinkAddress>(
  links: LinksStorage<A>,
  id: A
): Link<A>[];
/** Delete `id` and every link that uses it; the deleted links. */
export function deleteCascade<A extends LinkAddress>(
  links: LinksStorage<A>,
  id: A
): Link<A>[];
export function withCascade<S extends LinksStorage<LinkAddress>>(links: S): S;
export function netChanges<A extends LinkAddress>(
  changes: Change<A>[]
): Change<A>[];
export function sameLink<A extends LinkAddress>(
  a: Link<A> | null,
  b: Link<A> | null
): boolean;
export function snapshot<A extends LinkAddress>(
  links: LinksStorage<A>
): Link<A>[];

// Names

export interface NamesStore<A extends LinkAddress = number> {
  setName(id: A, name: string): A;
  getName(id: A): string | null;
  getByName(name: string): A | null;
  removeName(id: A): boolean;
  entries(): [A, string][];
}
export function isName(name: unknown): name is string;
export function createNames<A extends LinkAddress = number>(
  entries?: Iterable<[A, string]>
): NamesStore<A>;
export interface LinksNames<
  A extends LinkAddress = number,
> extends NamesStore<A> {
  withLinks(links: LinksStorage<A>): LinksNames<A>;
  dependencies(ids: Iterable<A>): Link<A>[];
  bindings(ids: Iterable<A>): Link<A>[];
  /** `bindings` and `dependencies` from one decoding pass. */
  namesOf(ids: Iterable<A>): { bindings: Link<A>[]; dependencies: Link<A>[] };
}
/** Names encoded as doublets in the same storage, without a sidecar. */
export function createLinksNames<A extends LinkAddress>(
  links: LinksStorage<A>
): LinksNames<A>;

// Links Notation

/** A reference is a string, a link is `{ id, values }`. */
export type LinoValue = string | { id: string | null; values: LinoValue[] };
export function group(values: LinoValue[]): LinoValue;
export function named(id: string, values: LinoValue[]): LinoValue;
export function parseLino(text: string): LinoValue[];
export function formatLino(document: LinoValue[]): string;
export function isBinary(bytes: Uint8Array): boolean;
export function decodeBinary(
  bytes: Uint8Array
): { document: LinoValue[]; options: any; size: number } | null;
export function encodeBinary(document: LinoValue[], options?: any): Uint8Array;
export function linksToLino<A extends LinkAddress>(
  links: LinksStorage<A>,
  options?: { names?: NamesStore<A> }
): string;
export function linksFromLino<A extends LinkAddress>(
  links: LinksStorage<A>,
  text: string,
  options?: { names?: NamesStore<A> }
): A[];
export function namesToLino(names: NamesStore): string;
export function namesFromLino(names: NamesStore, text: string): NamesStore;

// Queries

export interface QueryContext<A extends LinkAddress = number> {
  links: LinksStorage<A>;
  /**
   * The storage under `links` when it is a restricted view: references are
   * checked and failed writes undone there.
   */
  base?: LinksStorage<A>;
  names?: NamesStore<A>;
  /** Create missing references as points `(x: x x)`. */
  autoCreate?: boolean;
}
export function patternOf(value: LinoValue): any;
export function querySides(document: LinoValue[]): [any, any] | null;
/** Run `fn` as one atomic write; the net changes. */
export function transact<A extends LinkAddress>(
  context: QueryContext<A>,
  fn: (
    links: LinksStorage<A>,
    recorded: Change<A>[],
    named: A[],
    names?: NamesStore<A>
  ) => void
): Change<A>[];
/** Run a substitution query (LiNo text or a parsed document). */
export function runQuery<A extends LinkAddress>(
  context: QueryContext<A>,
  query: string | LinoValue[]
): Change<A>[];
export function rollback<A extends LinkAddress>(
  links: LinksStorage<A>,
  recorded: Change<A>[]
): void;

// Types

export interface TypeSystem<A extends LinkAddress = number> {
  root: A;
  /** Storage that holds the type hierarchy. */
  links: LinksStorage<A>;
  /** Whether committed writes can change the ancestry of other links. */
  affects(changes: Change<A>[], storage: LinksStorage<A>): boolean;
  typeOf(value: A | Link<A>): A | null;
  isType(id: A): boolean;
  parentsOf(type: A): A[];
  /** Itself first, breadth first. */
  ancestorsOf(type: A): A[];
  /** Whether `id` is a pair that gives a type one more parent. */
  isExtension(id: A): boolean;
  /** Of `type` through sub-types and parents; not reflexive. */
  isOf(value: A | Link<A>, type: A): boolean;
  /** `type` itself or of `type`. */
  isA(value: A | Link<A>, type: A): boolean;
  /** A type `(S: parent S)`, more parents through `Extends`. */
  define(parent?: A, ...more: A[]): number;
  /** A value `(v: type target)`. */
  instance(type: A, target?: A | null): number;
}
export function typeSystem<A extends LinkAddress>(
  links: LinksStorage<A>,
  markers: { root: A; extends?: A | null }
): TypeSystem<A>;
export function typeMarkers(links: NamedLinksStorage): {
  root: string;
  extends: string;
};
export function typeMarkers(
  links: LinksStorage<LinkAddress>,
  names: NamesStore
): { root: number; extends: number };
/** The point of `name`, created when missing. */
export function point(
  links: LinksStorage<LinkAddress>,
  names: NamesStore,
  name: string
): number;

// Permissions

export interface PermissionMarkers {
  allowRead: number;
  allowWrite: number;
  allowReference: number;
  anything: number;
}
export interface Policy<A extends LinkAddress = number> {
  markers: PermissionMarkers;
  /** Optional server-local cache; permission views continue to read live rules. */
  watch?(): {
    canRead(subject: number | null, link: Link<A>): boolean;
    refresh(
      changes: Change<A>[],
      storage: LinksStorage<A>
    ): (subject: number | null) => boolean;
    forget(subject: number | null): boolean;
  };
  canRead(subject: number | null, link: Link<A>): boolean;
  canWrite(subject: number | null, link: Link<A>): boolean;
  /**
   * Whether the subject may refer to the link without reading it. Without it
   * a view answers an unreadable address as a missing one.
   */
  canReference?(subject: number | null, link: Link<A>): boolean;
  canCreate(subject: number | null): boolean;
}
export function forbidden(what: string): LinksError;
export function createPolicy<A extends LinkAddress>(options: {
  rules: LinksStorage<A>;
  markers: PermissionMarkers;
  types: TypeSystem<A>;
}): Policy<A>;
/**
 * The storage as `subject` sees it. A link created through the view is the
 * subject's own while its source is 0; `forget(id)` drops that claim when
 * the link is gone. A reference the subject may not make (`canReference`)
 * throws `not-found`, the same as a missing address.
 */
export function withPermissions<T extends LinksStorage<LinkAddress>>(
  links: T,
  policy: Policy<ReturnType<T['delete']>>,
  subject: number | null | (() => number | null)
): T & {
  forget(id: ReturnType<T['delete']>): void;
  canReference(id: ReturnType<T['delete']>): boolean;
};
export function permissionMarkers(
  links: LinksStorage<LinkAddress>,
  names: NamesStore
): PermissionMarkers;
/** Write a rule; the address of the rule pair. */
export function allow<A extends LinkAddress>(
  rules: LinksStorage<A>,
  markers: PermissionMarkers,
  access: 'read' | 'write' | 'reference',
  subject: number,
  object: A
): number;

// Persistence

export interface PersistenceAdapter<A extends LinkAddress = number> {
  load(): Iterable<[A, A | 0, A | 0]> | Promise<Iterable<[A, A | 0, A | 0]>>;
  put(id: A, source: A | 0, target: A | 0): unknown;
  remove(id: A): unknown;
  flush?(): Promise<void>;
  close?(): unknown;
}
/** A cache adapter with a LiNo sync checkpoint sidecar. */
export interface SyncPersistenceAdapter<
  A extends LinkAddress = number,
> extends PersistenceAdapter<A> {
  loadState(): string | null | undefined | Promise<string | null | undefined>;
  saveState(text: string): unknown;
}
export function persistLinks<T extends LinksStorage<LinkAddress>>(
  links: T,
  adapter: PersistenceAdapter<ReturnType<T['delete']>>
): Promise<T & { flush(): Promise<void> }>;
export function triplesFromLino(text: string): [number, number, number][];
export function triplesOf<A extends LinkAddress>(
  links: LinksStorage<A>
): [A, A | 0, A | 0][];
export function localStorageAdapter(
  storage: {
    readonly length: number;
    key(index: number): string | null;
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
  },
  prefix?: string
): SyncPersistenceAdapter<LinkAddress>;
/** The part of `IDBFactory` the adapter uses. */
export interface IndexedDbFactory {
  open(name: string, version?: number): any;
}
export function indexedDbAdapter(
  indexedDB: IndexedDbFactory,
  name: string
): SyncPersistenceAdapter<LinkAddress> & {
  flush(): Promise<void>;
  close(): void;
};
export function linoTextAdapter(io: {
  read: () => string | Promise<string>;
  write: (text: string) => void;
}): SyncPersistenceAdapter<LinkAddress>;

// Framing (`clink --serve`)

export const MAX_MESSAGE_BYTES: number;
export function encodeMessage(text: string): Uint8Array;
export function createMessageReader(handlers: {
  onText: (text: string) => void;
  onBinary?: (bytes: Uint8Array) => void;
  maxBytes?: number;
}): { push(chunk: Uint8Array): void };

// Server

export interface LinksSession<A extends LinkAddress = number> {
  readonly subject: number | null;
  handle(document: LinoValue[]): LinoValue[];
  /** The text protocol. */
  request(text: string): string;
  /** The binary protocol: a packet of the same options. */
  requestBinary(bytes: Uint8Array): Uint8Array;
  deliver(changes: Change<A>[]): void;
  close(): void;
}
export interface LinksServer<A extends LinkAddress = number> {
  links: LinksStorage<A>;
  names: NamesStore<A>;
  policy: Policy<A> | null;
  /** The triplets of `links`, when the server is in triplet mode. */
  triplets?: TripletsView;
  session(options?: {
    subject?: number | null;
    onPush?: (document: LinoValue[]) => void;
  }): LinksSession<A>;
  readonly sessions: LinksSession<A>[];
}
export function createLinksServer<A extends LinkAddress>(options: {
  links: LinksStorage<A>;
  names?: NamesStore<A>;
  policy?: Policy<A> | null;
  authenticate?: ((token: string) => number | null) | null;
  autoCreate?: boolean;
  /** Speak triplets: link-cli's `docs/protocol/triplets.txt`. */
  triplets?: boolean;
  namedAddresses?: boolean;
}): LinksServer<A>;
export function changeToLino<A extends LinkAddress>(
  change: Change<A>,
  ref?: (id: A | 0) => string
): LinoValue;

// Synced client

export interface Transport {
  send(text: string): Promise<string>;
  onPush?(listener: (text: string) => void): () => void;
  close?(): unknown;
}
export interface SyncedChange<
  A extends LinkAddress = number,
> extends Change<A> {
  readonly origin: 'local' | 'remote' | 'rollback' | 'remap';
}
export interface PendingWrite<A extends LinkAddress = number> {
  kind: 'create' | 'create-at' | 'update' | 'delete';
  id: A;
  source: A | 0;
  target: A | 0;
  changes: Change<A>[];
}
export interface SyncedLinks<
  A extends LinkAddress = number,
> extends LinksStorage<A> {
  readonly cache: LinksStorage<A>;
  readonly names: LinksNames<A>;
  connect(transport: Transport): Promise<void>;
  disconnect(): void;
  readonly connected: boolean;
  /** Writes the server has not answered yet. */
  readonly pending: number;
  flush(): Promise<void>;
  /** The real address of a temporary one. */
  resolve(id: A): A;
  isTemporary(id: A): boolean;
  load(restriction?: QueryPart<A>[]): Promise<Link<A>[]>;
  subscribe(
    restriction?: QueryPart<A>[]
  ): Promise<{ id: number; links: Link<A>[] }>;
  unsubscribe(id: number): Promise<void>;
  /** A substitution query on the server; its changes enter the cache. */
  query(text: string): Promise<Change<A>[]>;
  onChange(listener: (change: SyncedChange<A>) => void): () => boolean;
  onError(
    listener: (error: Error, write: PendingWrite<A> | null) => void
  ): () => boolean;
  onRemap(listener: (temp: number, id: number) => void): () => boolean;
}
export type NamedSyncedLinks = Omit<SyncedLinks<LinkAddress>, 'createAt'> & {
  namedAddresses: true;
  createAt<T extends string>(id: T): T;
};
interface SyncedLinksOptions {
  transport?: Transport | null;
  cache?: LinksStorage<LinkAddress>;
}
export function createSyncedLinks(
  options: SyncedLinksOptions & { namedAddresses: true }
): NamedSyncedLinks;
export function createSyncedLinks(options?: SyncedLinksOptions): SyncedLinks;
/** Restore durable offline writes before connecting; await flush before reload. */
export function openSyncedLinks(
  options: SyncedLinksOptions & {
    adapter: SyncPersistenceAdapter<LinkAddress>;
    namedAddresses: true;
  }
): Promise<NamedSyncedLinks>;
export function openSyncedLinks(
  options: SyncedLinksOptions & {
    adapter: SyncPersistenceAdapter<LinkAddress>;
  }
): Promise<SyncedLinks>;
export function connectInProcess<A extends LinkAddress>(
  server: LinksServer<A>,
  options?: { subject?: number | null }
): Transport & { session: LinksSession<A> };
export function changesFromLino<A extends LinkAddress = LinkAddress>(
  document: LinoValue[],
  ref?: (text: string) => A | 0
): Change<A>[];

// Triplets

/** `(index: type from to)`: a type, and two parts that may be 0. */
export interface Triplet {
  index: number;
  type: number;
  from: number;
  to: number;
}
export type TripletQuery =
  | Partial<Record<keyof Triplet, number | null>>
  | (number | null | undefined)[];
export interface TripletMarkers {
  pair: number;
  nothing: number;
}
export interface TripletsReads {
  getTriplet(index: number): Triplet | null;
  isTriplet(index: number): boolean;
  eachTriplet(query?: TripletQuery): Triplet[];
  countTriplets(query?: TripletQuery): number;
}
export interface TripletsWrites {
  /** `(i: type from to)`; `type` must be a triplet. */
  createTriplet(type: number, from?: number, to?: number): number;
  createTripletPoint(): number;
  /** The triplet as it was before. */
  updateTriplet(index: number, type: number, from: number, to: number): Triplet;
  /** Every triplet removed, `index` first. */
  deleteTriplet(index: number): Triplet[];
}
/** A storage of doublets that also reads and writes the triplets in them. */
export interface TripletsView
  extends LinksStorage, TripletsReads, TripletsWrites {
  readonly markers: TripletMarkers;
  readonly names: NamesStore | undefined;
  readonly doublets: LinksStorage;
  /** The same view over a layer of the same storage. */
  over(other: LinksStorage): TripletsView;
  createTripletPointAt(address: number): void;
  /** How many doublets use the doublet at `id`, itself left out. */
  doubletUsages(id: number): number;
  /** What the doublet at `address` is in the encoding. */
  roleOf(address: number): { kind: string; triplet?: Triplet } | null;
}
export function tripletMarkers(links: NamedLinksStorage): {
  pair: string;
  nothing: string;
};
export function tripletMarkers(
  links: LinksStorage<LinkAddress>,
  names: NamesStore
): TripletMarkers;
export function matchesTriplet(triplet: Triplet, query?: TripletQuery): boolean;
/** What deleting `first` deletes, `first` first: it and what uses it. */
export function cascadeOf(
  triplets: Pick<TripletsReads, 'eachTriplet'>,
  first: Triplet
): Triplet[];
export function withTriplets(
  links: LinksStorage<LinkAddress>,
  options?: { names?: NamesStore; markers?: TripletMarkers }
): TripletsView;
export function withTripletPermissions(
  triplets: TripletsView,
  policy: Policy,
  subject: number | null,
  created?: Set<number>
): TripletsView;
export function processTripletsQuery(
  triplets: TripletsView,
  names: NamesStore | undefined,
  document: LinoValue[],
  named?: unknown[]
): TripletChange[];
export function transactTriplets<T>(
  context: { links: TripletsView; names?: NamesStore },
  fn: (
    triplets: TripletsView,
    names: NamesStore | undefined,
    named: unknown[]
  ) => T
): T;
export function packTriplets(
  document: LinoValue[],
  options?: unknown
): LinoValue[];
export function canonicalTriplets(document: LinoValue[]): LinoValue[];
export function createTripletsSession(session: {
  context: { links: TripletsView; names?: NamesStore };
  state: {
    subscriptions: Map<number, unknown>;
    next: number;
    format?: unknown;
  };
  nameRef: (id: number) => string;
  publish: (changes: TripletChange[]) => void;
  onPush?: (document: LinoValue[]) => void;
}): {
  operations: Record<string, ((argument: LinoValue) => LinoValue[]) | null>;
  list(): LinoValue[];
  query(document: LinoValue[]): LinoValue[];
  deliver(changes: TripletChange[], own: boolean): void;
};

// Synced triplets client

export interface TripletChange {
  readonly before: Triplet | null;
  readonly after: Triplet | null;
}
export interface SyncedTripletChange extends TripletChange {
  readonly origin: 'local' | 'remote' | 'rollback' | 'remap';
}
export interface PendingTripletWrite {
  kind: 'create' | 'update' | 'delete';
  index: number;
  type?: number;
  from?: number;
  to?: number;
  point?: boolean;
  changes: TripletChange[];
}
export interface SyncedTriplets extends TripletsReads, TripletsWrites {
  /** Without parts it is a point, like `createTripletPoint`. */
  createTriplet(type?: number, from?: number, to?: number): number;
  create(type?: number, from?: number, to?: number): number;
  update(index: number, type: number, from: number, to: number): number;
  delete(index: number): number;
  count(query?: TripletQuery): number;
  each(
    handler: (triplet: Triplet) => unknown,
    query?: TripletQuery
  ): typeof CONTINUE | typeof BREAK;
  connect(transport: Transport): Promise<void>;
  disconnect(): void;
  readonly connected: boolean;
  /** Writes the server has not answered yet. */
  readonly pending: number;
  flush(): Promise<void>;
  /** The real address of a temporary one. */
  resolve(index: number): number;
  isTemporary(index: number): boolean;
  load(restriction?: (number | null)[]): Promise<Triplet[]>;
  remoteCount(restriction?: (number | null)[]): Promise<number>;
  subscribe(
    restriction?: (number | null)[]
  ): Promise<{ id: number; triplets: Triplet[] }>;
  unsubscribe(id: number): Promise<void>;
  /** A substitution query on the server; its changes enter the cache. */
  query(text: string): Promise<TripletChange[]>;
  onChange(listener: (change: SyncedTripletChange) => void): () => boolean;
  onError(
    listener: (error: Error, write: PendingTripletWrite | null) => void
  ): () => boolean;
  onRemap(listener: (temp: number, index: number) => void): () => boolean;
}
export function createSyncedTriplets(options?: {
  transport?: Transport | null;
}): SyncedTriplets;
