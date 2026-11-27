const build = {
  version: '0.1.0',
  commit: import.meta.env.VITE_GIT_COMMIT || 'dev',
  buildTime: import.meta.env.VITE_BUILD_TIME || new Date().toISOString(),
  environment: import.meta.env.MODE,
};

export function FooterBuildInfo() {
  return (
    <div className="flex items-center space-x-4">
      <span>Version: {build.version}</span>
      <span>Commit: {build.commit}</span>
      <span>BuildTime: {build.buildTime}</span>
      <span>Env: {build.environment}</span>
    </div>
  );
}
