import React, { useState } from "react";
import Constants, { ExecutionEnvironment } from "expo-constants";
import { Platform, View, Text } from "../theme/Primitives";
import { Action, styles } from "../venues/VenueUI";
import { canUseGoogleMap } from "../../utils/googleMap";
import { VenueMapProps } from "./VenueMap.types";
import GoogleVenueMap from "./GoogleVenueMap";
import OpenVenueMap from "./OpenVenueMap";
const googleReady = canUseGoogleMap(
  Platform.OS,
  Constants.executionEnvironment === ExecutionEnvironment.StoreClient,
  !!Constants.expoConfig?.extra?.hasGoogleMapsAndroidKey,
);
export default function VenueMap(props: VenueMapProps) {
  const [useBackup, setUseBackup] = useState(false);
  return (
    <View style={{ gap: 12 }}>
      {!useBackup ? (
        <OpenVenueMap {...props} onUnavailable={() => setUseBackup(true)} />
      ) : !googleReady ? (
        <>
          <Text style={styles.text}>
            The map could not load. The server may still be waking up.
          </Text>
          <Action title="Try again" onPress={() => setUseBackup(false)} />
        </>
      ) : (
        <>
          <Text style={styles.text}>
            OpenStreetMap is unavailable. Using the backup map.
          </Text>
          <GoogleVenueMap {...props} />
        </>
      )}
    </View>
  );
}
