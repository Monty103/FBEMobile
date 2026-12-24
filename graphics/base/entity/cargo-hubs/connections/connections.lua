local pathPrefix, heightE

local function create_layered_variation(frame_index, has_shadow, has_glow)
  local width = 222
  local height = 270

  local width1 = 220
  local height1 = 168

  local width2 = 148
  local height2 = 198

  local width3 = 152
  local height3
  if string.find(pathPrefix, "planet") then height3 = 190 else height3 = 164 end
  local shift3Y
  if string.find(pathPrefix, "planet") then shift3Y = -14 else shift3Y = -20.5 end

  local widthS = 254
  local heightS = 216

  local widthE = 96

  local line_length = 8

  local x = 0
  local y = 0
  local x1 = 0
  local y1 = 0
  local x2 = 0
  local y2 = 0
  local x3 = 0
  local y3 = 0
  local xS = 0
  local yS = 0
  local xE = 0
  local yE = 0

  if frame_index then
    local column_index = (frame_index - 1) % line_length
    local row_index = ((frame_index - 1) - column_index) / line_length
    x = column_index * width
    y = row_index * height
    x1 = column_index * width1
    y1 = row_index * height1
    x2 = column_index * width2
    y2 = row_index * height2
    x3 = column_index * width3
    y3 = row_index * height3
    xS = column_index * widthS
    yS = row_index * heightS
    xE = column_index * widthE
    yE = row_index * heightE
  end

  local result =
  {
    {
      render_layer = "lower-object-above-shadow",
      filename = pathPrefix .. "connections-0.png",
      width = width,
      height = height,
      x = x,
      y = y,
      shift = util.by_pixel( 2.5, -1.0),
      scale = 0.5
    },
    {
      render_layer = "lower-object-overlay",
      filename = pathPrefix .. "connections-1.png",
      width = width1,
      height = height1,
      x = x1,
      y = y1,
      shift = util.by_pixel( 0.5, -24.0),
      scale = 0.5
    },
    {
      render_layer = "object-under",
      filename = pathPrefix .. "connections-2.png",
      width = width2,
      height = height2,
      x = x2,
      y = y2,
      shift = util.by_pixel( -2.5, -6.0),
      scale = 0.5
    },
    {
      render_layer = "object",
      layers =
      {
        {
          filename = pathPrefix .. "connections-3.png",
          width = width3,
          height = height3,
          x = x3,
          y = y3,
          shift = util.by_pixel(-1.0, shift3Y),
          scale = 0.5,
        }
      }
    }
  }
  if has_shadow then
    table.insert(result[4].layers,
                 {
                   filename = "__base__/graphics/entity/cargo-hubs/connections/shared-connections-shadow.png",
                   width = widthS,
                   height = heightS,
                   x = xS,
                   y = yS,
                   scale = 0.5,
                   shift = util.by_pixel( 32.5, 9.0),
                   draw_as_shadow = true
                 })
  end
  if has_glow then
    table.insert(result[4].layers,
                 {
                   filename = "__base__/graphics/entity/cargo-hubs/connections/shared-connections-emission.png",
                   width = widthE,
                   height = heightE,
                   x = xE,
                   y = yE,
                   shift = util.by_pixel( 0.5, -16.5),
                   scale = 0.5,
                   draw_as_glow = true,
                   blend_mode = "additive"
                 })
  end
  return result
end

return function(pathPrefix_, heightE_)
  pathPrefix = pathPrefix_
  heightE = heightE_

  return
  {
    tileset =
    {
      {
        -- top wall
        {
          create_layered_variation(5),
          create_layered_variation(7),
        },
        {
          create_layered_variation(6),
          create_layered_variation(8)
        }
      },
      {
        -- right wall
        {
          create_layered_variation(1, true),
          create_layered_variation(3, true),
        },
        {
          create_layered_variation(2, true),
          create_layered_variation(4, true)
        }
      },
      {
        -- bottom wall
        {
          create_layered_variation(9, false, true),
          create_layered_variation(11, true),
        },
        {
          create_layered_variation(10, true),
          create_layered_variation(12, true)
        }
      },
      {
        -- left wall
        {
          create_layered_variation(13),
          create_layered_variation(15),
        },
        {
          create_layered_variation(14),
          create_layered_variation(16)
        }
      },
      {{
        -- top-left outer corner
        create_layered_variation(19),
        create_layered_variation(20)
      }},
      {{
        -- top-right outer corner
        create_layered_variation(17, true),
        create_layered_variation(18, true)
      }},
      {{
        -- bottom-left outer corner
        create_layered_variation(23, true),
        create_layered_variation(24, true)
      }},
      {{
        -- bottom-right outer corner
        create_layered_variation(21, true),
        create_layered_variation(22, true, true)
      }},
      {{
        -- top-left inner corner
        create_layered_variation(27),
        create_layered_variation(28)
      }},
      {{
        -- top-right inner corner
        create_layered_variation(25, true),
        create_layered_variation(26, true)
      }},
      {{
        -- bottom-left inner corner
        create_layered_variation(31),
        create_layered_variation(32, false, true)
      }},
      {{
        -- bottom-right inner corner
        create_layered_variation(29, true),
        create_layered_variation(30, true)
      }}
    },
    tileset_mapping =
    {
      [ 10] = {7, 10},
      [ 11] = {7, 10},
      [ 14] = 7,
      [ 15] = 7,
      [ 26] = {7, 10},
      [ 27] = {7, 10},
      [ 30] = 7,
      [ 31] = 7,
      [ 34] = {2, 4},
      [ 35] = {2, 4},
      [ 38] = {2, 4},
      [ 39] = {2, 4},
      [ 40] = {5, 12},
      [ 41] = {5, 12},
      [ 42] = {4, 10, 12},
      [ 43] = {4, 10, 12},
      [ 44] = {5, 12},
      [ 45] = {5, 12},
      [ 46] = {4, 12},
      [ 47] = {4, 12},
      [ 50] = {2, 4},
      [ 51] = {2, 4},
      [ 54] = {2, 4},
      [ 55] = {2, 4},
      [ 56] = 5,
      [ 57] = 5,
      [ 58] = {4, 10},
      [ 59] = {4, 10},
      [ 60] = 5,
      [ 61] = 5,
      [ 62] = 4,
      [ 63] = 4,
      [ 74] = {7, 10},
      [ 75] = {7, 10},
      [ 78] = 7,
      [ 79] = 7,
      [ 90] = {7, 10},
      [ 91] = {7, 10},
      [ 94] = 7,
      [ 95] = 7,
      [ 98] = {2, 4},
      [ 99] = {2, 4},
      [102] = {2, 4},
      [103] = {2, 4},
      [104] = {5, 12},
      [105] = {5, 12},
      [106] = {4, 10, 12},
      [107] = {4, 10, 12},
      [108] = {5, 12},
      [109] = {5, 12},
      [110] = {4, 12},
      [111] = {4, 12},
      [114] = {2, 4},
      [115] = {2, 4},
      [118] = {2, 4},
      [119] = {2, 4},
      [120] = 5,
      [121] = 5,
      [122] = {4, 10},
      [123] = {4, 10},
      [124] = 5,
      [125] = 5,
      [126] = 4,
      [127] = 4,
      [130] = {8, 9},
      [131] = 8,
      [134] = {8, 9},
      [135] = 8,
      [136] = {1, 3},
      [137] = {1, 3},
      [138] = {3, 9, 10},
      [139] = {3, 10},
      [140] = {1, 3},
      [141] = {1, 3},
      [142] = {3, 9},
      [143] = 3,
      [146] = {8, 9},
      [147] = 8,
      [150] = {8, 9},
      [151] = 8,
      [152] = {1, 3},
      [153] = {1, 3},
      [154] = {3, 9, 10},
      [155] = {3, 10},
      [156] = {1, 3},
      [157] = {1, 3},
      [158] = {3, 9},
      [159] = 3,
      [160] = {6, 11},
      [161] = {6, 11},
      [162] = {2, 9, 11},
      [163] = {2, 11},
      [164] = {6, 11},
      [165] = {6, 11},
      [166] = {2, 9, 11},
      [167] = {2, 11},
      [168] = {1, 11, 12},
      [169] = {1, 11, 12},
      [170] = {9, 10, 11, 12},
      [171] = {10, 11, 12},
      [172] = {1, 11, 12},
      [173] = {1, 11, 12},
      [174] = {9, 11, 12},
      [175] = {11, 12},
      [176] = {6, 11},
      [177] = {6, 11},
      [178] = {2, 9, 11},
      [179] = {2, 11},
      [180] = {2, 11},
      [181] = {2, 11},
      [182] = {2, 9, 11},
      [183] = {2, 11},
      [184] = {1, 11},
      [185] = {1, 11},
      [186] = {9, 10, 11},
      [187] = {10, 11},
      [188] = {1, 11},
      [189] = {1, 11},
      [190] = {9, 11},
      [191] = 11,
      [194] = {8, 9},
      [195] = 8,
      [198] = {8, 9},
      [199] = 8,
      [200] = {1, 3},
      [201] = {1, 3},
      [202] = {3, 9, 10},
      [203] = {3, 10},
      [204] = {1, 3},
      [205] = {1, 3},
      [206] = {3, 9},
      [207] = 3,
      [210] = {8, 9},
      [211] = 8,
      [214] = {8, 9},
      [215] = 8,
      [216] = {1, 3},
      [217] = {1, 3},
      [218] = {3, 9, 10},
      [219] = {3, 10},
      [220] = {1, 3},
      [221] = {1, 3},
      [222] = {3, 9},
      [223] = 3,
      [224] = 6,
      [225] = 6,
      [226] = {2, 9},
      [227] = 2,
      [228] = 6,
      [229] = 6,
      [230] = {2, 9},
      [231] = 2,
      [232] = {1, 12},
      [233] = {1, 12},
      [234] = {9, 10, 12},
      [235] = {10, 12},
      [236] = {1, 12},
      [237] = {1, 12},
      [238] = {9, 12},
      [239] = 12,
      [240] = 6,
      [241] = 6,
      [242] = {2, 9},
      [243] = 2,
      [244] = 6,
      [245] = 6,
      [246] = {2, 9},
      [247] = 2,
      [248] = 1,
      [249] = 1,
      [250] = {9, 10},
      [251] = 10,
      [252] = 1,
      [253] = 1,
      [254] = 9,
    },
    bridge_horizontal_narrow =
    {
      create_layered_variation(38)
    },
    bridge_vertical_narrow =
    {
      create_layered_variation(33)
    },
    bridge_horizontal_wide =
    {
      create_layered_variation(34),
      create_layered_variation(35)
    },
    bridge_vertical_wide =
    {
      create_layered_variation(36),
      create_layered_variation(37)
    },
    bridge_crossing =
    {
      create_layered_variation(39),
      create_layered_variation(40)
    }
  }
end
