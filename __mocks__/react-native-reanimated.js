'use strict';
const React = require('react');
const { View, Text, Image, Animated } = require('react-native');

const Reanimated = {
  default: {
    View,
    Text,
    Image,
    ScrollView: View,
    FlatList: View,
    createAnimatedComponent: component => component,
    Value: Animated.Value,
    event: () => () => {},
    add: () => new Animated.Value(0),
    eq: () => 0,
    set: () => 0,
    cond: () => 0,
    interpolate: () => 0,
    View,
    Text,
    ScrollView: View,
    call: () => {},
  },
  useSharedValue: (init) => ({ value: init }),
  useAnimatedStyle: (fn) => {
    try { fn(); } catch (_) {}
    return {};
  },
  withSpring: (val) => val,
  withTiming: (val) => val,
  withSequence: (val) => val,
  withDelay: (_delay, val) => val,
  withRepeat: (val) => val,
  runOnJS: fn => fn,
  runOnUI: fn => fn,
  Easing: { linear: t => t, ease: t => t, quad: t => t },
  Animated,
};

// Named exports
module.exports = Reanimated;
module.exports.useSharedValue = Reanimated.useSharedValue;
module.exports.useAnimatedStyle = Reanimated.useAnimatedStyle;
module.exports.withSpring = Reanimated.withSpring;
module.exports.withTiming = Reanimated.withTiming;
module.exports.withSequence = Reanimated.withSequence;
module.exports.withDelay = Reanimated.withDelay;
module.exports.withRepeat = Reanimated.withRepeat;
module.exports.runOnJS = Reanimated.runOnJS;
module.exports.runOnUI = Reanimated.runOnUI;
module.exports.Easing = Reanimated.Easing;
module.exports.default = Reanimated.default;
