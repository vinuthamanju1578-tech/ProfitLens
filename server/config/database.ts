import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

let memoryServer: MongoMemoryServer | null = null;
let isConnected = false;
let activeMode: 'external' | 'embedded' | 'none' = 'none';
let activeUri = '';
let activeWarning: string | null = null;
let activeError: string | null = null;
let connectInFlight: Promise<{ mode: 'external' | 'embedded'; uri: string }> | null = null;

export interface ConnectDatabaseOptions {
  /**
   * Deprecated and ignored for safety. Configured MONGODB_URI errors always throw,
   * and production requires MONGODB_URI unless ALLOW_EMBEDDED_DB=true is explicitly set.
   */
  allowFallbackWithWarning?: boolean;
}

/**
 * Strips accidental surrounding quotes, smart quotes, newlines, or a duplicated
 * "MONGODB_URI=" / "MONGODB_URI:" / "export MONGODB_URI=" prefix that users
 * sometimes paste into cloud secret managers.
 */
export function normalizeMongoUri(raw?: string): string {
  if (!raw) return '';
  let value = raw.trim().replace(/[\r\n]+/g, '');
  if (/^export\s+/i.test(value)) {
    value = value.replace(/^export\s+/i, '').trim();
  }
  if (/^MONGODB_URI\s*[=:]/i.test(value)) {
    value = value.replace(/^MONGODB_URI\s*[=:]/i, '').trim();
  }
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'")) ||
    (value.startsWith('“') && value.endsWith('”')) ||
    (value.startsWith('‘') && value.endsWith('’'))
  ) {
    value = value.slice(1, -1).trim();
  }
  return value;
}

function isValidMongoScheme(uri?: string): uri is string {
  if (!uri) return false;
  return /^mongodb(\+srv)?:\/\/.+/i.test(uri.trim());
}

/**
 * Returns a safe, non-secret description of why MONGODB_URI failed validation.
 * Never returns the URI itself or any credentials.
 */
function describeInvalidMongoUri(uri: string): string {
  const schemeMatch = uri.match(/^([a-z][a-z0-9+.-]*):\/\//i);
  if (schemeMatch) {
    return `Detected scheme "${schemeMatch[1]}://" instead.`;
  }
  if (/mongodb\.net/i.test(uri)) {
    return 'Looks like a MongoDB Atlas host missing the "mongodb+srv://" prefix.';
  }
  if (/^(MY_|YOUR_|<|mongodb_uri$|placeholder)/i.test(uri)) {
    return 'Value looks like a placeholder rather than a real connection string.';
  }
  return `No "mongodb://" or "mongodb+srv://" prefix found (value length: ${uri.length}).`;
}

export function getDatabaseMode(): 'external' | 'embedded' | 'none' {
  return activeMode;
}

export function getDatabaseStatus(): {
  connected: boolean;
  mode: 'external' | 'embedded' | 'none';
  persistent: boolean;
  warning: string | null;
  error: string | null;
} {
  return {
    connected: isConnected && mongoose.connection.readyState === 1,
    mode: activeMode,
    persistent: activeMode === 'external',
    warning: activeWarning,
    error: activeError,
  };
}

export async function connectDatabase(
  _options: ConnectDatabaseOptions = {}
): Promise<{ mode: 'external' | 'embedded'; uri: string }> {
  if (isConnected && mongoose.connection.readyState === 1 && (activeMode === 'external' || activeMode === 'embedded')) {
    return { mode: activeMode, uri: activeUri };
  }

  if (connectInFlight) {
    return connectInFlight;
  }

  connectInFlight = (async () => {
    const rawEnvUri = normalizeMongoUri(process.env.MONGODB_URI);
    const isProduction = process.env.NODE_ENV === 'production';
    const envAllowEmbedded = process.env.ALLOW_EMBEDDED_DB?.trim().toLowerCase();
    const allowEmbeddedInProd = envAllowEmbedded === 'true';

    activeError = null;
    activeWarning = null;

    if (rawEnvUri) {
      if (!isValidMongoScheme(rawEnvUri)) {
        const hint = describeInvalidMongoUri(rawEnvUri);
        const msg =
          `Invalid MONGODB_URI (must start with "mongodb://" or "mongodb+srv://"). ${hint} Update or remove MONGODB_URI in Settings > Secrets. Refusing fallback to temporary in-memory storage.`;
        activeMode = 'none';
        activeError = msg;
        isConnected = false;
        throw new Error(msg);
      }

      try {
        await mongoose.connect(rawEnvUri, {
          serverSelectionTimeoutMS: 8000,
        });
        isConnected = true;
        activeMode = 'external';
        activeUri = rawEnvUri;
        activeWarning = null;
        activeError = null;
        console.log('[MongoDB] Connected to configured MONGODB_URI (persistent storage).');
        return { mode: 'external' as const, uri: activeUri };
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        const isAuthError = /bad auth|authentication failed|auth failed/i.test(reason);
        const authHint = isAuthError
          ? ' Check the database user and password in MongoDB Atlas (Database Access), remove any < > brackets around the password, and URL-encode special characters (@, :, /, ?, #, %) in MONGODB_URI under Settings > Secrets.'
          : '';
        const msg = `Failed to connect to configured MONGODB_URI: ${reason}.${authHint} Refusing fallback to temporary in-memory storage.`;
        activeMode = 'none';
        activeError = msg;
        isConnected = false;
        throw new Error(msg);
      }
    }

    // MONGODB_URI is not set
    if (isProduction && !allowEmbeddedInProd) {
      const msg =
        'Missing MONGODB_URI environment variable in production. Configure a valid, reachable MongoDB Atlas or self-hosted MongoDB URI (or explicitly set ALLOW_EMBEDDED_DB=true for ephemeral preview).';
      activeMode = 'none';
      activeError = msg;
      isConnected = false;
      throw new Error(msg);
    }

    activeWarning = isProduction
      ? 'ALLOW_EMBEDDED_DB=true is enabled in production with no MONGODB_URI. Running with temporary non-persistent embedded MongoDB — data will be lost on server restart.'
      : 'MONGODB_URI is not set in development. Running with temporary non-persistent embedded MongoDB — data will be lost on server restart.';
    console.warn('[MongoDB WARNING]', activeWarning);

    // Start local embedded MongoDB instance (development/tests, or production only when ALLOW_EMBEDDED_DB=true)
    try {
      memoryServer = await MongoMemoryServer.create({
        instance: {
          dbName: 'profitlens_dss',
        },
      });
    } catch {
      memoryServer = await MongoMemoryServer.create({
        instance: {
          dbName: 'profitlens_dss',
          storageEngine: 'wiredTiger',
        },
      });
    }

    const uri = memoryServer.getUri();
    if (!isValidMongoScheme(uri)) {
      const msg = `Embedded MongoDB returned an invalid URI: ${uri}`;
      activeMode = 'none';
      activeError = msg;
      isConnected = false;
      throw new Error(msg);
    }

    await mongoose.connect(uri);
    isConnected = true;
    activeMode = 'embedded';
    activeUri = uri;
    activeError = null;
    console.log(`[MongoDB] Connected to local embedded MongoDB instance at ${uri}`);
    return { mode: 'embedded' as const, uri: activeUri };
  })();

  try {
    return await connectInFlight;
  } finally {
    connectInFlight = null;
  }
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
  isConnected = false;
  activeMode = 'none';
  activeUri = '';
  activeWarning = null;
  activeError = null;
}
