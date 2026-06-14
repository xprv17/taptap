const BluetoothClassic = {
  isBluetoothEnabled: jest.fn(() => Promise.resolve(true)),
  requestBluetoothEnabled: jest.fn(() => Promise.resolve(true)),
  getBondedDevices: jest.fn(() => Promise.resolve([])),
  connectToDevice: jest.fn(() => Promise.resolve({ address: '00:00:00:00:00:00', name: 'TestDevice' })),
  accept: jest.fn(() => Promise.resolve({ address: '00:00:00:00:00:00', name: 'TestDevice' })),
  cancelAccept: jest.fn(() => Promise.resolve()),
};

module.exports = BluetoothClassic;
