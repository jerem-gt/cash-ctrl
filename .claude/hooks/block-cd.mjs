// PreToolUse (Bash|PowerShell) : refuse tout changement de répertoire, qui déclenche une confirmation.
import process from 'node:process';

let raw = '';
process.stdin.on('data', (chunk) => (raw += chunk));
process.stdin.on('end', () => {
  const command = JSON.parse(raw || '{}').tool_input?.command ?? '';
  const changesDir = /(^|&&|\|\||[;|(`]|\$\()\s*(cd|pushd|Set-Location|sl)(\s|$)/im.test(command);
  if (!changesDir) return;
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason:
          'Commande refusée : pas de cd. Le répertoire courant est déjà la racine du repo cash-ctrl. ' +
          'Relance sans cd : npm --prefix client|server run …, git -C <dir> …, npx eslint <chemins absolus>, chemins absolus.',
      },
    }),
  );
});
