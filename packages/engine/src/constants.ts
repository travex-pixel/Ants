// Every tunable number of the simulation lives here (blueprint tab F, "Initial constants").
export const SURFACE_W = 512;
export const SURFACE_H = 512;
export const SURFACE_CELLS = SURFACE_W * SURFACE_H;

export const FP = 16; // positions are 16.16 fixed-point cells
export const ONE = 1 << FP;

export const TICKS_PER_DAY = 7200;
export const TICKS_PER_HOUR = 300;

export const ANT_CAPACITY = 12288;
export const FOOD_CAPACITY = 256;

// Scent
export const TILE_SHIFT = 4; // 16 x 16 cell tiles
export const TILES_W = SURFACE_W >> TILE_SHIFT;
export const TILES_H = SURFACE_H >> TILE_SHIFT;
export const TRAIL_DECAY_K8 = 64933; // 0.5^(8/600) in Q16: half-life 600 ticks, applied every 8 ticks
export const TRAIL_FLOOR = 8; // a tile retires when its peak falls below this
export const TRAIL_SENSE_MIN = 24;
export const TRAIL_DEPOSIT_SUGAR = 620;
export const TRAIL_DEPOSIT_PROTEIN = 520;
export const FOOT_SHIFT = 2; // footprint grid is quarter resolution
export const FOOT_W = SURFACE_W >> FOOT_SHIFT;
export const FOOT_H = SURFACE_H >> FOOT_SHIFT;
export const FOOT_DECAY_K64 = 65133; // half-life one colony-day, applied every 64 ticks
export const FOOT_DEPOSIT = 48;

// Movement and sensing
export const WALK_SPEED = 32768; // 0.5 cell per tick
export const SENSOR_REACH = 3; // cells
export const SENSOR_ANGLE = 23; // of 256: about 32 degrees
export const DECIDE_EVERY = 4;

// Foraging
export const SEARCH_MIN = 1200;
export const SEARCH_SPREAD = 600;
export const LOAD_TICKS = 20;
export const REST_AFTER_SUCCESS_MIN = 20;
export const REST_AFTER_SUCCESS_SPREAD = 40;
export const REST_AFTER_FAILURE_MIN = 600;
export const REST_AFTER_FAILURE_SPREAD = 1200;
export const RECRUITS_PER_RETURN = 2;
export const ENTRANCE_RADIUS = 2;

// Food
export const PLANT_CAP = 120;
export const PLANT_REFILL_PER_DAY = 700;
export const INSECT_MIN = 5;
export const INSECT_SPREAD = 76;
export const INSECT_LIFETIME = 2 * TICKS_PER_DAY;
export const INSECTS_PER_DAY = 10;
export const STARTER_MIN_DIST = 40;
export const STARTER_SPREAD = 30;
