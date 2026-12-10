const detect = require('../services/analytics/sourceAnalysis');

const cases = [
  ['TS generic is not React', 'async function f(): Promise<Response> { return fetch(u) }', 'api.ts', 'React', false],
  ['JSX in .jsx is React', 'const A = () => <Card title="x" />', 'A.jsx', 'React', true],
  ['"Route not found" is not React Router', "res.status(404).json({ message: 'Route not found' })", 'app.js', 'React Router', false],
  ['Redis createClient is not Supabase', 'const client = createClient({ url })', 'cache.js', 'Supabase', false],
  ['Bootstrap is not Tailwind', '<div className="p-3 text-center bg-light">', 'A.jsx', 'Tailwind CSS', false],
  ['Tailwind colours are Tailwind', '<div className="bg-slate-900 text-gray-400">', 'A.jsx', 'Tailwind CSS', true],
  ['config file is not Node.js', 'module.exports = {}', 'tailwind.config.js', 'Node.js', false],
  ['require fs is Node.js', "const fs = require('fs')", 'server.js', 'Node.js', true],
];

for (const [name, code, file, tech, expected] of cases) {
  const got = detect(code, file).includes(tech);
  console.log(got === expected ? 'PASS' : 'FAIL', '-', name);
}