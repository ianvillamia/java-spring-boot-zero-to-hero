// Practice settings: which model reviews quiz answers.
export function createSettingsService({ userState, grader }) {
  function get() {
    const saved = userState.readSettings();
    return { graderModel: grader.models[saved.graderModel] ? saved.graderModel : grader.defaultModel };
  }
  function set(next) {
    const settings = { ...get(), ...next };
    if (!grader.models[settings.graderModel]) settings.graderModel = grader.defaultModel;
    userState.writeSettings(settings);
    return settings;
  }
  return { get, set };
}
