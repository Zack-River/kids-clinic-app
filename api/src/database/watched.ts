import type { PrismaMariaDb } from '@prisma/adapter-mariadb';

type Factory = PrismaMariaDb;
type Adapter = Awaited<ReturnType<Factory['connect']>>;
type Transaction = Awaited<ReturnType<Adapter['startTransaction']>>;
type Query = Parameters<Adapter['executeRaw']>[0];

const change =
  /^\s*(?:INSERT\s+(?:IGNORE\s+)?INTO|REPLACE\s+INTO|UPDATE|DELETE\s+FROM|TRUNCATE\s+TABLE)\s+([`\w]+(?:\.[`\w]+)?)/i;
const reads = /\b(?:FROM|JOIN)\s+([`\w]+(?:\.[`\w]+)?)/gi;
const tableOf = (name: string) => name.replaceAll('`', '').split('.').at(-1)!;

export const changedTable = (sql: string): string | undefined => {
  const found = change.exec(sql);
  return found ? tableOf(found[1]) : undefined;
};
export const readTables = (sql: string): string[] => [...sql.matchAll(reads)].map(([, name]) => tableOf(name));

/** Hands every call on, except those that are replaced. */
const except = <T extends object>(target: T, own: Partial<T>): T =>
  new Proxy(target, {
    get(_, key) {
      if (key in own) return own[key as keyof T];
      const value: unknown = Reflect.get(target, key, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });

/**
 * The database connection, telling which tables were changed. It hears of a change only once that change
 * is final: after the commit, and never after a rollback. So no feature has to remember to say it.
 */
export function watched(
  factory: Factory,
  onChange: (tables: string[]) => Promise<void>,
  onRead?: (tables: string[]) => void,
): Factory {
  const seen = (query: Query) => onRead?.(readTables(query.sql));
  /** A new row goes through queryRaw, because its number is asked back. So both calls are watched. */
  const both = (target: Adapter | Transaction, changed: (table: string) => Promise<void> | void) => {
    const run =
      <T>(call: (query: Query) => Promise<T>) =>
      async (query: Query) => {
        const answer = await call(query);
        const table = changedTable(query.sql);
        if (table) await changed(table);
        return answer;
      };
    return {
      queryRaw: run((query) => {
        seen(query);
        return target.queryRaw(query);
      }),
      executeRaw: run((query) => target.executeRaw(query)),
    };
  };
  const inside = (transaction: Transaction): Transaction => {
    const tables = new Set<string>();
    return except(transaction, {
      ...both(transaction, (table) => void tables.add(table)),
      commit: async () => {
        await transaction.commit();
        if (tables.size) await onChange([...tables]);
      },
    } as Partial<Transaction>);
  };
  return except(factory, {
    connect: async () => {
      const adapter = await factory.connect();
      return except(adapter, {
        ...both(adapter, (table) => onChange([table])),
        startTransaction: async (...level: Parameters<Adapter['startTransaction']>) =>
          inside(await adapter.startTransaction(...level)),
      } as Partial<Adapter>);
    },
  } as Partial<Factory>);
}
