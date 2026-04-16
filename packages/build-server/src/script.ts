import { spawn } from 'child_process'; // FIX: We use spawn instead of exec to prevent memory crashes
import readline from 'readline'; // FIX: We use readline to perfectly chunk logs line-by-line
import path from 'path';
import fs from 'fs';
import Redis from 'ioredis';

// --- ENVIRONMENT SETUP ---
const PROJECT_ID = process.env.PROJECT_ID || 'local-project';
const DEPLOYMENT_ID = process.env.DEPLOYMENT_ID || 'local-deployment';
const WORKSPACE_DIR = path.join(__dirname, 'workspace');

// Initialize Redis. If REDIS_URL is not provided, it assumes we are running locally.
const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

/**
 * Publishes a single line of log text to Redis so the user can see it live.
 */
async function publishLog(message: string, level: 'INFO' | 'ERROR' | 'WARN' = 'INFO') {
  const logEntry = JSON.stringify({
    projectId: PROJECT_ID,
    deploymentId: DEPLOYMENT_ID,
    level,
    message,
    timestamp: new Date().toISOString(),
  });

  // Send the message to a specific "room" (channel) for this deployment
  await redis.publish(`logs:${DEPLOYMENT_ID}`, logEntry);

  // Also print it to our terminal so we can see it while debugging
  console.log(`[${level}] ${message}`);
}

/**
 * FIX: The Allow-list Security Validator.
 * Instead of guessing bad words (which hackers can bypass), we only allow EXACT
 * framework commands that we trust.
 */
function validateBuildScript(packageJsonPath: string): boolean {
  try {
    const pkg = JSON.parse(fs.readFileSync(packageJsonPath, 'utf-8'));
    const buildScript = pkg.scripts?.build;

    if (!buildScript) {
      publishLog("No 'build' script found in package.json. Skipping build step.", 'INFO');
      return true;
    }

    // 1. Hard Blocklist for obvious malicious characters
    const maliciousPatterns = [
      '/',
      '..',
      '$(',
      '`',
      'curl',
      'wget',
      'bash',
      'sh',
      'python',
      'ruby',
    ];
    for (const pattern of maliciousPatterns) {
      if (buildScript.includes(pattern)) {
        publishLog(`SECURITY ALERT: Build script contains blocked pattern: '${pattern}'`, 'ERROR');
        return false;
      }
    }

    // 2. Strict Allow-list for primary commands
    // We split the script by spaces to find the very first word they are trying to run.
    const firstCommand = buildScript.trim().split(' ')[0];
    const allowedCommands = [
      'next',
      'vite',
      'react-scripts',
      'nuxt',
      'gatsby',
      'astro',
      'svelte-kit',
      'tsc',
      'webpack',
      'esbuild',
    ];

    if (!allowedCommands.includes(firstCommand)) {
      publishLog(
        `SECURITY ALERT: Command '${firstCommand}' is not in our approved framework list.`,
        'ERROR'
      );
      return false;
    }

    return true; // The script is safe!
  } catch (error) {
    publishLog('Failed to read or parse package.json. Is it valid JSON?', 'ERROR');
    return false;
  }
}

/**
 * FIX: The Streaming Command Runner.
 * Uses `spawn` to handle infinite data output, and `readline` to ensure
 * we don't chop words in half.
 */
async function runCommand(command: string, args: string[]): Promise<void> {
  publishLog(`Executing: ${command} ${args.join(' ')}`);

  return new Promise((resolve, reject) => {
    // spawn creates a background process. It does not store output in memory!
    const child = spawn(command, args, {
      cwd: WORKSPACE_DIR,
      shell: true, // Required for Windows compatibility or finding npm in the PATH
    });

    // Wrap the raw data streams in readline to perfectly extract line-by-line text
    const stdoutReader = readline.createInterface({ input: child.stdout });
    const stderrReader = readline.createInterface({ input: child.stderr });

    stdoutReader.on('line', (line) => {
      publishLog(line, 'INFO');
    });

    stderrReader.on('line', (line) => {
      // npm outputs warnings to stderr. We mark it as WARN, not ERROR.
      publishLog(line, 'WARN');
    });

    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`Command failed with exit code ${code}`));
      } else {
        resolve();
      }
    });
  });
}

/**
 * The Main Engine: Validates, Installs, and Builds.
 */
async function main() {
  try {
    await publishLog('Build container initialized. Validating workspace...', 'INFO');

    const packageJsonPath = path.join(WORKSPACE_DIR, 'package.json');

    if (fs.existsSync(packageJsonPath)) {
      // Step 1: Security Validation
      if (!validateBuildScript(packageJsonPath)) {
        throw new Error('Build aborted due to security violation.');
      }

      // Step 2: Smart Installation
      await publishLog('Starting dependency installation...', 'INFO');
      const hasLockfile = fs.existsSync(path.join(WORKSPACE_DIR, 'package-lock.json'));

      if (hasLockfile) {
        await runCommand('npm', ['ci']); // Faster, strictly follows package-lock
      } else {
        await runCommand('npm', ['install']);
      }

      // Step 3: Run the build
      const pkg = JSON.parse(fs.readFileSync(packageJsonPath, 'utf-8'));
      if (pkg.scripts?.build) {
        await publishLog('Starting project build...', 'INFO');
        await runCommand('npm', ['run', 'build']);
      }
    } else {
      await publishLog('No package.json found. Treating as a static HTML project.', 'INFO');
    }

    await publishLog('Build step completed successfully!', 'INFO');

    // TODO: Task 1.4 - Here is where we will detect the output folder (dist, build) and upload to S3.
  } catch (error: any) {
    await publishLog(`Deployment Failed: ${error.message}`, 'ERROR');
    process.exit(1);
  } finally {
    // ALWAYS disconnect Redis, otherwise the Docker container will stay awake forever!
    redis.quit();
  }
}

// Start the program
main();
