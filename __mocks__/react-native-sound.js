const Sound = jest.fn().mockImplementation((_file, _base, callback) => {
  if (callback) callback(null);
  return {
    play: jest.fn(cb => cb && cb(true)),
    stop: jest.fn(),
    release: jest.fn(),
  };
});

Sound.setCategory = jest.fn();
Sound.MAIN_BUNDLE = 'MAIN_BUNDLE';

module.exports = Sound;
