// Runs the Cursor CLI for one review: read-only "ask" mode in an empty throwaway folder.
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

const MAX_OUTPUT = 1_000_000;

export function cleanEnv() {
  const env = { ...process.env };
  for (const name of Object.keys(env)) {
    if (name.startsWith('ELECTRON_')) delete env[name];
  }
  // The packaged app starts with a short PATH; make the usual places visible.
  const extra = [path.join(os.homedir(), '.local', 'bin'), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin'];
  env.PATH = [...new Set([...(env.PATH || '').split(':').filter(Boolean), ...extra])].join(':');
  return env;
}

export function runCursorAgent({ program, modelId, prompt, workspace, timeoutMs }) {
  return new Promise((resolve) => {
    // Read-only "ask" mode in an empty throwaway folder: the grader can't touch any files.
    const args = ['-p', '--mode', 'ask', '--trust', '--workspace', workspace, '--model', modelId, prompt];
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;

    let child;
    try {
      child = spawn(program, args, { cwd: workspace, env: cleanEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (error) {
      resolve({ code: -1, stdout, stderr, timedOut, spawnError: error });
      return;
    }

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGTERM');
      setTimeout(() => child.kill('SIGKILL'), 3000).unref();
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      if (stdout.length < MAX_OUTPUT) stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      if (stderr.length < MAX_OUTPUT) stderr += chunk;
    });
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    child.on('error', (error) => finish({ code: -1, stdout, stderr, timedOut, spawnError: error }));
    child.on('close', (code) => finish({ code, stdout, stderr, timedOut }));
  });
}
