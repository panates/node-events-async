const fs = require('node:fs');
const path = require('node:path');

function postBuild() {
  const projectRoot = process.cwd();
  const json = JSON.parse(
    fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf-8'),
  );

  const buildDir = path.join(projectRoot, 'build');
  delete json.private;
  delete json.scripts;
  delete json.devDependencies;

  fs.writeFileSync(
    path.resolve(buildDir, 'package.json'),
    JSON.stringify(json, undefined, 2),
    'utf-8',
  );
  fs.copyFileSync(
    path.resolve('./README.md'),
    path.resolve(buildDir, 'README.md'),
  );
  fs.copyFileSync(path.resolve('./LICENSE'), path.resolve(buildDir, 'LICENSE'));
}

postBuild();
