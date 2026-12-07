export type MapPath = {
  id: string;
  d: string;
  x: number;
  y: number;
};

export type ProvinceMapPath = {
  id: string;
  d: string;
  active: boolean;
};

export type CityPoint = readonly [number, number];

export type ProvinceMapBounds = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type MapTransform = {
  scale: number;
  x: number;
  y: number;
};
