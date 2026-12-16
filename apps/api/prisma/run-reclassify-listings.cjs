/**
 * Approved catalog reclassification of 7 existing listings (taxonomy v2).
 *
 * Default mode is a read-only dry run. Every other mode is explicit:
 *
 *   node ./prisma/run-reclassify-listings.cjs
 *   node ./prisma/run-reclassify-listings.cjs --apply --audit-file ./reclassify-audit.json
 *   node ./prisma/run-reclassify-listings.cjs --verify [--audit-file ./reclassify-audit.json]
 *   node ./prisma/run-reclassify-listings.cjs --rollback --audit-file ./reclassify-audit.json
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

function parseArgs(argv) {
  const modes = ['--apply', '--verify', '--rollback'].filter((flag) => argv.includes(flag));
  if (modes.length > 1) {
    throw new Error(`Choose one of --apply, --verify, --rollback (got ${modes.join(' ')})`);
  }
  const auditIndex = argv.indexOf('--audit-file');
  const auditFile = auditIndex === -1 ? null : argv[auditIndex + 1];
  if (auditIndex !== -1 && !auditFile) {
    throw new Error('--audit-file needs a path');
  }
  return {
    mode: modes.length === 0 ? 'dry-run' : modes[0].slice(2),
    auditFile: auditFile ? path.resolve(auditFile) : null,
  };
}

const { CatalogReclassificationAbortError, runCatalogReclassification } = loadCompiled();

async function main() {
  const { mode, auditFile } = parseArgs(process.argv.slice(2));
  if (mode === 'apply' && !auditFile) {
    throw new Error('--apply needs --audit-file <path> for the rollback snapshot');
  }
  if (mode === 'rollback' && !auditFile) {
    throw new Error('--rollback needs --audit-file <path>');
  }

  const audit =
    auditFile && mode !== 'apply' ? JSON.parse(fs.readFileSync(auditFile, 'utf8')) : null;

  const prisma = new PrismaClient();
  try {
    await runCatalogReclassification({
      prisma,
      mode,
      audit,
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
  if (
    error instanceof CatalogReclassificationAbortError ||
    error?.name === 'CatalogReclassificationAbortError'
  ) {
    console.error(error.message);
  } else {
    console.error(error);
  }
  process.exit(1);
});
