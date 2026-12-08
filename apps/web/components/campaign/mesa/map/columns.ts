export const TOKEN_COLUMNS = "id, campaign_id, scene_id, character_id, label, color, kind, image_url, size, hidden, icon, rotation, fill, icon_color, icon_fill, border, x, y, w, h, vida_visivel, vida, condicoes";
export const SCENE_COLUMNS = "id, campaign_id, name, url, grid_cell, grid_x, grid_y, grid_show, position, floor, legacy_cols, fog, square_size, square_unit, diagonal";
export const PRESET_COLUMNS = "id, campaign_id, label, kind, color, image_url, size, notes, hp_max, icon, fill, icon_color, icon_fill, border";
export const DRAWING_COLUMNS = "id, campaign_id, scene_id, author_id, kind, points, color, width, mestre, created_at";
export const FOG_COLUMNS = "id, campaign_id, scene_id, mode, shape, points, radius";
export const WALL_COLUMNS = "id, campaign_id, scene_id, kind, points, aberta";
export const LIGHT_COLUMNS = "id, campaign_id, scene_id, x, y, raio, cor, intensidade";
