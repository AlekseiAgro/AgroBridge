/**
 * Approved catalog reclassification of 7 existing listings (taxonomy v2).
 *
 * Default mode is a read-only dry run. Every other mode is explicit:
 *
 *   node ./prisma/run-reclassify-listings.cjs
 *   node ./prisma/run-reclassify-listings.cjs --apply --audit-file ./reclassify-audit.json --confirm-database <name>
 *   node ./prisma/run-reclassify-listings.cjs --verify [--audit-file ./reclassify-audit.json]
 *   node ./prisma/run-reclassify-listings.cjs --rollback --audit-file ./reclassify-audit.json --confirm-database <name>
 *
 * Every mode first prints the database name, server and role the connection
 * reports. Run the dry run, read that line, then pass the same name to
 * --confirm-database; --apply and --rollback refuse to run without a match.
 *
 * --apply refuses to overwrite an existing audit file and writes it before any
 * database change. Keep that file: --rollback and the full --verify need it.
 *
 * Production images copy prisma/ and dist/, not apps/api/src, so this wrapper
 * loads the compiled implementation from dist/ and does not use ts-node.
 */
const fs = require('fs');
const path = require('path');

const { PrismaClient } = require('@prisma/client');

function loadCompiled() {
  const compiledPath = path.join(
    __dirname,
    '..',
    'dist',
    'catalog-migration',
    'reclassify-listings.js',
  );
  try {
    return require(compiledPath);
  } catch (error) {
    if (error && error.code === 'MODULE_NOT_FOUND') {
      error.message =
        `Compiled catalog reclassification not found at ${compiledPath}. ` +
        'Build the API first (`pnpm --filter @agrobridge/api build`). ' +
        'This command does not load apps/api/src or ts-node.';
    }
    throw error;
  }
}

class UsageError extends Error {}

function parseArgs(argv) {
  const modes = ['--apply', '--verify', '--rollback'].filter((flag) => argv.includes(flag));
  if (modes.length > 1) {
    throw new UsageError(`Choose one of --apply, --verify, --rollback (got ${modes.join(' ')})`);
  }
  const known = new Set([...modes, '--audit-file', '--confirm-database']);
  const optionValue = (flag) => {
    const index = argv.indexOf(flag);
    if (index === -1) return null;
    const value = argv[index + 1];
    if (!value || value.startsWith('--')) {
      throw new UsageError(`${flag} needs a value`);
    }
    return value;
  };
  const auditFile = optionValue('--audit-file');
  const confirmDatabase = optionValue('--confirm-database');
  const unknown = argv.filter((arg) => arg.startsWith('--') && arg !== '--' && !known.has(arg));
  if (unknown.length > 0) {
    throw new UsageError(`Unknown option(s): ${unknown.join(' ')}`);
  }
  return {
    mode: modes.length === 0 ? 'dry-run' : modes[0].slice(2),
    auditFile: auditFile ? path.resolve(auditFile) : null,
    confirmDatabase,
  };
}

const {
  CatalogReclassificationAbortError,
  NOTHING_COMMITTED: NO_CHANGES,
  runCatalogReclassification,
} = loadCompiled();

async function main() {
  const { mode, auditFile, confirmDatabase } = parseArgs(process.argv.slice(2));
  if (mode === 'apply' && !auditFile) {
    throw new UsageError('--apply needs --audit-file <path> for the rollback snapshot');
  }
  if (mode === 'rollback' && !auditFile) {
    throw new UsageError('--rollback needs --audit-file <path>');
  }

  const audit =
    auditFile && mode !== 'apply' ? JSON.parse(fs.readFileSync(auditFile, 'utf8')) : null;

  const prisma = new PrismaClient();
  try {
    await runCatalogReclassification({
      prisma,
      mode,
      audit,
      confirmDatabase,
      saveAudit: (snapshot) => {
        fs.writeFileSync(auditFile, `${JSON.stringify(snapshot, null, 2)}\n`, { flag: 'wx' });
        console.log(`Audit snapshot written to ${auditFile}`);
      },
    });
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  if (error instanceof UsageError) {
    console.error(`Usage error: ${error.message}\n${NO_CHANGES}`);
  } else if (
    error instanceof CatalogReclassificationAbortError ||
    error?.name === 'CatalogReclassificationAbortError'
  ) {
    console.error(error.message);
  } else {
    console.error(error);
  }
  process.exit(1);
});
