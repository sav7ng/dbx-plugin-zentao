import { execSync } from 'node:child_process';

try {
  execSync('npx tsc --noEmit', { stdio: 'inherit' });
  execSync('npx vite build', { stdio: 'inherit' });
  // Required marker for `dbx-plugin dev` to trigger sandbox UI reload.
  console.log('DBX_UI_BUILD_SUCCESS');
} catch (error) {
  process.exit(typeof error?.status === 'number' ? error.status : 1);
}
