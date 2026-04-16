module.exports = {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [2, 'always', ['api', 'build-server', 'proxy', 'web', 'shared', 'infra', 'root']],
  },
};
