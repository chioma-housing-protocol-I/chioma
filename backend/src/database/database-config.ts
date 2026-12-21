import { DataSourceOptions } from 'typeorm';
import { PostgresConnectionOptions } from 'typeorm/driver/postgres/PostgresConnectionOptions';
import { SnakeNamingStrategy } from 'typeorm-naming-strategies';
import { PoolConfigValidator } from './pool-config.validator';

type DatabaseEnv = Record<string, string | undefined>;

interface ReplicationNodeConfig {
  host: string;
  port: number;
  username: string;
  password: string;
  database: string;
  ssl: false | { rejectUnauthorized: boolean };
}

function parseNumber(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function buildSslConfig(
  env: DatabaseEnv,
): false | { rejectUnauthorized: boolean } {
  if (env.DB_SSL !== 'true') {
    return false;
  }

  return {
    rejectUnauthorized: env.DB_SSL_REJECT_UNAUTHORIZED === 'true',
  };
}

function buildPrimaryNode(env: DatabaseEnv): ReplicationNodeConfig {
  return {
    host: env.DB_HOST || 'localhost',
    port: parseNumber(env.DB_PORT, 5432),
    username: env.DB_USERNAME || 'postgres',
    password: env.DB_PASSWORD || 'password',
    database: env.DB_NAME || 'chioma_db',
    ssl: buildSslConfig(env),
  };
}

export function hasReplicaDatabaseConfig(
  env: DatabaseEnv = process.env,
): boolean {
  return Boolean(
    env.DB_REPLICA_HOST &&
    env.DB_REPLICA_USERNAME &&
    env.DB_REPLICA_PASSWORD &&
    env.DB_REPLICA_NAME,
  );
}

export function buildReplicationConfig(
  env: DatabaseEnv = process.env,
): NonNullable<PostgresConnectionOptions['replication']> | undefined {
  if (env.DATABASE_URL || !hasReplicaDatabaseConfig(env)) {
    return undefined;
  }

  return {
    master: buildPrimaryNode(env),
    slaves: [
      {
        host: env.DB_REPLICA_HOST!,
        port: parseNumber(env.DB_REPLICA_PORT, 5432),
        username: env.DB_REPLICA_USERNAME!,
        password: env.DB_REPLICA_PASSWORD!,
        database: env.DB_REPLICA_NAME!,
        ssl: buildSslConfig(env),
      },
    ],
  };
}

export function createDatabaseConnectionOptions(
  rootDir: string,
  migrations: string[],
  env: DatabaseEnv = process.env,
): DataSourceOptions {
  const poolMin = parseNumber(env.DB_POOL_MIN, 5);
  const poolMax = parseNumber(env.DB_POOL_MAX, 20);
  const poolIdleTimeout = parseNumber(env.DB_POOL_IDLE_TIMEOUT, 30000);
  const poolConnTimeout = parseNumber(env.DB_POOL_CONNECTION_TIMEOUT, 2000);
  const backpressureQueueSize = parseNumber(
    env.DB_POOL_BACKPRESSURE_MAX_QUEUE,
    100,
  );
  const backpressureQueueTimeoutMs = parseNumber(
    env.DB_POOL_BACKPRESSURE_QUEUE_TIMEOUT_MS,
    poolConnTimeout,
  );
  // A hard server-side ceiling on every statement. The application-level
  // interceptor only maps the resulting driver error to a clean 408; without
  // this setting a runaway query would keep running after the HTTP timeout.
  const queryTimeoutMs = parseNumber(env.DB_QUERY_TIMEOUT_MS, 30_000);

  // Validate pool and backpressure configuration
  const validator = new PoolConfigValidator();
  validator.validateAndLog(
    {
      min: poolMin,
      max: poolMax,
      idleTimeoutMillis: poolIdleTimeout,
      connectionTimeoutMillis: poolConnTimeout,
      backpressureQueueSize,
      backpressureQueueTimeoutMs,
    },
    false, // Non-strict mode: warn but don't throw
  );

  const baseOptions: DataSourceOptions = {
    type: 'postgres',
    namingStrategy: new SnakeNamingStrategy(),
    entities: [`${rootDir}/modules/**/*.entity{.ts,.js}`],
    migrations,
    migrationsTableName: 'migrations',
    migrationsTransactionMode: 'each',
    synchronize: false,
    logging: env.TYPEORM_LOGGING === 'true',
    logger: 'advanced-console',
    extra: {
      max: poolMax,
      min: poolMin,
      idleTimeoutMillis: poolIdleTimeout,
      connectionTimeoutMillis: poolConnTimeout,
      // `pg` forwards `options` verbatim to the server on connection, so
      // this applies to every pooled and replicated connection.
      options: `-c statement_timeout=${queryTimeoutMs}`,
      query_timeout: queryTimeoutMs,
    },
  };

  if (env.DATABASE_URL) {
    return {
      ...baseOptions,
      url: env.DATABASE_URL,
    };
  }

  const replication = buildReplicationConfig(env);
  if (replication) {
    return {
      ...baseOptions,
      replication,
    };
  }

  return {
    ...baseOptions,
    host: env.DB_HOST,
    port: parseNumber(env.DB_PORT, 5432),
    username: env.DB_USERNAME,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
    ssl: buildSslConfig(env),
  };
}
