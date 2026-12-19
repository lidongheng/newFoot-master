const TeamProfileGenerator = require('./teamProfileGenerator');

async function main() {
  const args = process.argv.slice(2);
  if (args.length !== 2 || args[0] !== '--team' || !/^[1-9]\d*$/.test(args[1])) {
    throw new Error('用法：node processors/teamProfileGeneratorUpdate.js --team <序号>');
  }

  const generator = new TeamProfileGenerator();
  const result = await generator.generateOne(args[1], { source: 'final', update: true });
  if (!result) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
