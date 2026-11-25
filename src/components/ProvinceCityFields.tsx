import type { ReactNode } from "react";
import { citiesForProvince, findCity, PROVINCES } from "@/lib/places";

interface ProvinceCityFieldsProps {
  province: string;
  city: string;
  onChange: (next: { province: string; city: string }) => void;
  provinceId: string;
  cityId: string;
  provinceLabel?: string;
  cityLabel?: string;
  provinceNote?: ReactNode;
  cityNote?: ReactNode;
  layoutClassName?: string;
  provincePlaceholder?: string;
  provinceRequired?: boolean;
  maxLength?: number;
}

export function ProvinceCityFields({
  province,
  city,
  onChange,
  provinceId,
  cityId,
  provinceLabel = "Province",
  cityLabel = "City or town",
  provinceNote,
  cityNote,
  layoutClassName = "k-grid",
  provincePlaceholder = "Select a province",
  provinceRequired = false,
  maxLength = 80,
}: ProvinceCityFieldsProps) {
  const optionsId = `${cityId}-options`;
  // Suggest towns from the saved province, or the one a known city implies, but never display an unsaved guess.
  const cities = citiesForProvince(province || findCity(city)?.province || "");

  return (
    <div className={layoutClassName}>
      <div className="k-field">
        <label className="k-label" htmlFor={provinceId}>{provinceLabel} {provinceNote}</label>
        <select
          id={provinceId}
          className="k-select"
          value={province}
          required={provinceRequired}
          onChange={(e) => {
            const next = e.target.value;
            onChange({ province: next, city: city && findCity(city, next) ? city : "" });
          }}
        >
          <option value="">{provincePlaceholder}</option>
          {province && !PROVINCES.includes(province) && <option value={province}>{province}</option>}
          {PROVINCES.map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
      </div>
      <div className="k-field">
        <label className="k-label" htmlFor={cityId}>{cityLabel} {cityNote}</label>
        <input
          id={cityId}
          className="k-input"
          list={optionsId}
          value={city}
          maxLength={maxLength}
          disabled={!province && !city}
          placeholder={province || city ? "Choose a suggestion or type a place" : "Choose a province first"}
          onChange={(e) => {
            const next = e.target.value;
            onChange({ province: province || findCity(next)?.province || "", city: next });
          }}
        />
        <datalist id={optionsId}>
          {cities.map((option) => <option key={option} value={option} />)}
        </datalist>
      </div>
    </div>
  );
}
