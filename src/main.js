// @ts-check
import './styles.css';
import { renderShell } from './ui/shell.js';

const root = document.getElementById('app');
if (!root) throw new Error('Missing #app root element');
renderShell(root);
