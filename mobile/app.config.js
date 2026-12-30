// Keep build-specific Maps keys in environment variables rather than app.json.
module.exports = ({ config }) => ({
  ...config,
  extra: {
    ...config.extra,
    // The backup map closes an installed Android app that was built without this key.
    hasGoogleMapsAndroidKey: !!process.env.GOOGLE_MAPS_ANDROID_KEY,
  },
  plugins: [
    ...(config.plugins || []),
    [
      "react-native-maps",
      {
        ...(process.env.GOOGLE_MAPS_ANDROID_KEY
          ? { androidGoogleMapsApiKey: process.env.GOOGLE_MAPS_ANDROID_KEY }
          : {}),
        ...(process.env.GOOGLE_MAPS_IOS_KEY
          ? { iosGoogleMapsApiKey: process.env.GOOGLE_MAPS_IOS_KEY }
          : {}),
      },
    ],
  ],
});
