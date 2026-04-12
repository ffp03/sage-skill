import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';

/**
 * Manages the global project registry at ~/.sage/projects.json
 * and per-project session/tab state.
 */

const SAGE_HOME = join(homedir(), '.sage');
const PROJECTS_FILE = join(SAGE_HOME, 'projects.json');

function ensureSageHome() {
  if (!existsSync(SAGE_HOME)) {
    mkdirSync(SAGE_HOME, { recursive: true });
  }
}

function loadProjects() {
  ensureSageHome();
  if (!existsSync(PROJECTS_FILE)) {
    return {};
  }
  try {
    return JSON.parse(readFileSync(PROJECTS_FILE, 'utf-8'));
  } catch (e) {
    return {};
  }
}

function saveProjects(projects) {
  ensureSageHome();
  writeFileSync(PROJECTS_FILE, JSON.stringify(projects, null, 2));
}

export function listProjects() {
  return loadProjects();
}

export function addProject(name, path) {
  const projects = loadProjects();
  projects[name] = { path, addedAt: new Date().toISOString() };
  saveProjects(projects);
  return projects[name];
}

export function removeProject(name) {
  const projects = loadProjects();
  if (projects[name]) {
    delete projects[name];
    saveProjects(projects);
    return true;
  }
  return false;
}

export function getProject(name) {
  const projects = loadProjects();
  return projects[name] || null;
}

export function getProjectPath(name) {
  const project = getProject(name);
  return project ? project.path : null;
}
