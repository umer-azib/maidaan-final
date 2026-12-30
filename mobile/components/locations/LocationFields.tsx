import React from "react";
import { View } from "../theme/Primitives";
import { FormInput } from "../ui/FormInput";
import { useCities } from "../../services/locationService";
import { areaTitle } from "../../utils/areas";
import { AreaPicker } from "./AreaPicker";

export interface PlaceIds {
  areaId: string;
  subAreaId: string;
}
interface Props extends PlaceIds {
  label?: string;
  onChange: (place: PlaceIds) => void;
  /** Only the profile form has a home address next to the area. */
  address?: string;
  onAddressChange?: (address: string) => void;
}

/** One main area with an optional sub-area, saved separately. */
export function LocationFields({ areaId, subAreaId, label, onChange, address = "", onAddressChange }: Props) {
  const { cities } = useCities();
  const areas = cities[0]?.areas ?? [];
  const current = subAreaId || areaId;
  const titleOf = (id: string) => (id ? `${areaTitle(areas, id).replace(/^All of /, "")}, Lahore` : "");
  return (
    <View style={{ gap: 12 }}>
      <AreaPicker
        single
        label={label}
        value={current ? [current] : []}
        onChange={([id = ""]) => {
          const main = areas.find((area) => area.id === id || area.subAreas.some((sub) => sub.id === id));
          onChange({ areaId: main?.id ?? "", subAreaId: main && main.id !== id ? id : "" });
          // Fills the address in, but never replaces one that was typed.
          if (onAddressChange && (!address.trim() || address === titleOf(current))) onAddressChange(titleOf(id));
        }}
      />
      {onAddressChange ? (
        <FormInput label="Home address (required)" placeholder="House, street or area" value={address} onChangeText={onAddressChange} />
      ) : null}
    </View>
  );
}
