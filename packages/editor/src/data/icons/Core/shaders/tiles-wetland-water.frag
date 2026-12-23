#version 330

layout(std140) uniform EffectUniforms
{
    vec2 resolution;
    vec2 backgroundOffset;
    float padding_0;
    float timeRaw;
    float uTime;
    float zoom;
    vec4 uSpecularLightness;
    vec4 uFoamColor;
    float animationSpeed;
    float animationScale;
    float darkThreshold;
    float reflectionThreshold;
    float specularThreshold;
    float daytimeAlpha;
    uint isPuddle;
    float lightmapAlpha;
    int imageVariationsCount;
} _50;

uniform sampler2DArray imageTexture;
uniform sampler2D waterMaskTexture;
uniform sampler2D noiseTexture;
uniform sampler2D mask1Texture;
uniform sampler2D mask2Texture;

in vec4 vColor;
in vec2 vUV;
layout(location = 0) out vec4 fragColor;
in vec4 maskUVs;
layout(location = 1) out vec4 lightColor;
float time;
float timePan;
float imageTexScale;
vec4 waterColour;

vec2 panningUVs(vec2 uv, vec2 speed, float time_1)
{
    return uv + sin(vec2(time_1) / speed);
}

float random(vec2 st)
{
    float s = dot(st, vec2(12.345600128173828125, 34.141498565673828125));
    return fract(sin(s) * 45678.8984375);
}

vec3 getRandomVariationUV(vec2 uv, int variationsCount)
{
    vec2 param = floor(uv);
    return vec3(uv, floor(random(param) * float(variationsCount)));
}

vec4 fetchImageTexture(vec2 uvA, vec2 uvB)
{
    vec2 uv = mix(uvA, uvB, vec2(0.800000011920928955078125)) * 1.75;
    vec2 param = uv;
    int param_1 = _50.imageVariationsCount;
    return texture(imageTexture, getRandomVariationUV(param, param_1));
}

float fetchMaskTexture(sampler2D mask1Texture_1, sampler2D mask2Texture_1, vec4 maskUVs_1, float time_1)
{
    float mask = 1.0;
    vec2 mask1UV = maskUVs_1.xy;
    vec2 mask2UV = maskUVs_1.zw;
    if (mask1UV.x > (-1.0))
    {
        mask = texture(mask1Texture_1, mask1UV).x;
        if (mask2UV.x > (-1.0))
        {
            mask *= texture(mask2Texture_1, mask2UV).x;
        }
        else
        {
            if (mask2UV.x <= (-2.0))
            {
                float timeScale = (-mask2UV.x) - 2.0;
                float wave = (sin((time_1 * timeScale) + mask2UV.y) + 1.0) * 0.357142865657806396484375;
                mask = 1.0 - smoothstep(wave, wave + 0.300000011920928955078125, 1.0 - mask);
            }
        }
    }
    return mask;
}

void main()
{
    time = _50.uTime * 9.9999997473787516355514526367188e-06;
    timePan = time * 100.0;
    imageTexScale = 5.0;
    waterColour = vColor;
    vec4 rawMask = texelFetch(waterMaskTexture, ivec2(gl_FragCoord.xy), 0);
    vec4 foamColor = _50.uFoamColor * 10.0;
    vec4 specularLightness = _50.uSpecularLightness * 10.0;
    float depth = _50.animationScale * 0.89999997615814208984375;
    vec2 uv = vUV;
    vec2 noiseUV = uv * _50.reflectionThreshold;
    float speedBase = 10.0 * _50.animationSpeed;
    vec2 uvDir = vec2(speedBase) / foamColor.xy;
    vec2 param = noiseUV;
    vec2 param_1 = uvDir;
    float param_2 = timePan;
    vec4 _noise1 = texture(noiseTexture, panningUVs(param, param_1, param_2));
    vec2 uvDir2 = vec2(speedBase) / specularLightness.xy;
    vec2 param_3 = noiseUV * 2.0;
    vec2 param_4 = uvDir2;
    float param_5 = timePan;
    vec4 _noise2 = texture(noiseTexture, panningUVs(param_3, param_4, param_5));
    vec2 param_6 = noiseUV * 2.0;
    vec2 param_7 = uvDir2 / vec2(3.0);
    float param_8 = timePan;
    vec4 _noise3 = texture(noiseTexture, panningUVs(param_6, param_7, param_8));
    vec2 panningUV1 = vec2(_noise1.x, _noise2.x);
    vec2 panningUV2 = vec2(_noise1.y, _noise2.y);
    vec2 panningUV3 = _noise3.xy;
    vec2 uv1 = mix(panningUV1, uv, vec2(0.89999997615814208984375));
    vec2 uv2 = mix(uv1, uv, vec2(0.60000002384185791015625));
    vec2 uv3 = mix(uv1, uv, vec2(1.0));
    vec2 uv4 = panningUV2.yx;
    vec2 uv5 = mix(uv1, uv, vec2(0.89999997615814208984375));
    vec4 _noise4 = texture(noiseTexture, (vec2(panningUV3.x) * 12.0) + uv4);
    float sinTime = sin(time * 500.0) / 800.0;
    float cosTime = 1.0;
    vec2 newTime = mix(uvDir2, uvDir, vec2((1.0 + sinTime) / 2.0));
    vec2 param_9 = uv2 * 5.0;
    vec2 param_10 = vec2(1.0) - newTime;
    float param_11 = timePan;
    vec4 caustic1 = texture(noiseTexture, panningUVs(param_9, param_10, param_11));
    vec2 param_12 = uv2 * 10.0;
    vec2 param_13 = vec2(cosTime) - uvDir2;
    float param_14 = timePan;
    vec4 caustic2 = texture(noiseTexture, panningUVs(param_12, param_13, param_14));
    vec2 param_15 = uv5 * 10.0;
    vec2 param_16 = vec2(1.0) - newTime;
    float param_17 = timePan;
    vec4 wave1 = texture(noiseTexture, panningUVs(param_15, param_16, param_17));
    vec2 param_18 = uv3 * 10.0;
    vec2 param_19 = (vec2(1.0) - newTime) * 10.0;
    float param_20 = timePan;
    vec2 param_21 = uv1 * 15.0;
    vec2 param_22 = newTime;
    float param_23 = timePan;
    float specular = texture(noiseTexture, panningUVs(param_18, param_19, param_20)).w * texture(noiseTexture, panningUVs(param_21, param_22, param_23)).y;
    vec2 param_24 = uv;
    vec2 param_25 = uv;
    caustic1 = mix(caustic1, caustic2, vec4(clamp(fetchImageTexture(param_24, param_25).w - 0.100000001490116119384765625, 0.0, 1.0)));
    vec2 param_26 = uv2 * 10.0;
    vec2 param_27 = vec2(1.0) - newTime;
    float param_28 = timePan;
    vec2 param_29 = uv5 * 10.0;
    vec2 param_30 = newTime.yx / vec2(1.5);
    float param_31 = timePan;
    vec4 deepWater = max(vec4(vec3(texture(noiseTexture, panningUVs(param_26, param_27, param_28)).w) / vec3(8.0), 0.0), vec4(vec3(texture(noiseTexture, panningUVs(param_29, param_30, param_31)).w) / vec3(10.0), 0.0));
    waterColour -= mix(vec4(vec3(texture(noiseTexture, uv2 * 10.0).w / 8.0), 0.0), deepWater, vec4(clamp(depth - 0.5, 0.0, 1.0)));
    waterColour = mix(waterColour, vec4(waterColour.x * (texture(noiseTexture, vUV * 0.100000001490116119384765625).w * 2.0), waterColour.y * (texture(noiseTexture, (vUV * 0.100000001490116119384765625) + vec2(0.5)).w * 2.0), waterColour.z * (texture(noiseTexture, (vUV * (-0.100000001490116119384765625)) + vec2(0.5)).w * 2.0), 1.0), vec4(0.100000001490116119384765625));
    vec2 param_32 = uv1;
    vec2 param_33 = uv + vec2(0.300000011920928955078125);
    vec2 param_34 = uv1;
    vec2 param_35 = uv + vec2(0.300000011920928955078125);
    vec4 finalImage = mix(vec4(fetchImageTexture(param_32, param_33).xyz, 1.0), waterColour, vec4(1.0 - clamp((fetchImageTexture(param_34, param_35).w - _50.darkThreshold) / (depth * 1.5), 0.0, 1.0)));
    vec4 caustics = vec4((vec3(0.9412000179290771484375, 1.0, 0.419600009918212890625) * vec3(caustic1.z)) * clamp(1.0 - (depth * 0.5), 0.0, 1.0), 1.0);
    vec4 wavesBreakup = max(vec4(0.0, 0.0, 0.0, 1.0), vec4(0.976499974727630615234375, 1.0, 0.627499997615814208984375, 0.08200000226497650146484375) * vec4(vec3(wave1.y) * 0.189999997615814208984375, 1.0));
    vec4 waves = max(vec4(0.0, 0.0, 0.0, 1.0), vec4(0.976499974727630615234375, 1.0, 0.627499997615814208984375, 0.08200000226497650146484375) * vec4(vec3(wave1.y) * clamp(1.0 - (depth * 0.949999988079071044921875), 0.0, 1.0), 1.0));
    vec4 spec = vec4((vec3(0.5724999904632568359375, 0.91369998455047607421875, 1.0) * waterColour.xyz) * vec3(pow(smoothstep(0.0, 0.800000011920928955078125, (specular + 0.20000000298023223876953125) - _noise4.x), 2.0)), 0.0);
    spec = max(spec, spec + vec4(vec3(1.0) * vec3(pow(smoothstep(0.0, 0.800000011920928955078125, (specular + _50.specularThreshold) - _noise4.x) * 3.0, 5.0)), 0.0));
    spec = max(spec - vec4(0.02999999932944774627685546875, 0.02999999932944774627685546875, 0.02999999932944774627685546875, 0.0), vec4(0.0));
    spec = clamp(spec, vec4(0.0), vec4(1.0));
    vec4 mask = rawMask - vec4(specular * 6.0);
    float waterShadow = smoothstep(0.85000002384185791015625 * rawMask.x, 0.89999997615814208984375, rawMask.x - (wavesBreakup.x * 2.0));
    float reflectionMask = smoothstep(0.449999988079071044921875 * rawMask.x, 0.699999988079071044921875, rawMask.x - (wavesBreakup.x * 4.0));
    vec4 foamMask = vec4(smoothstep(vec3(0.64999997615814208984375), vec3(2.0 - mask.z), vec3(mask.z)), 0.0);
    foamMask += clamp((vec4(smoothstep(vec3(0.5 * mask.z), vec3(0.550000011920928955078125 - mask.z), vec3(mask.z)) * (1.0 - (wavesBreakup.x * 30.0)), 0.0) * 2.0) * mask.z, vec4(0.0), vec4(1.0));
    fragColor = mix(vec4(finalImage.xyz, 1.0) + waves, (vec4(finalImage.xyz, 1.0) + caustics) + waves, vec4(clamp(_50.daytimeAlpha, 0.300000011920928955078125, 1.0)));
    caustics = vec4(pow(vec3(1.0) - caustics.xyz, vec3(3.0)), 1.0);
    waves = vec4(pow(vec3(1.0) - waves.xyz, vec3(1.0)), 1.0);
    fragColor = mix(vec4(finalImage.xyz, 1.0) / waves, (vec4(finalImage.xyz, 1.0) / caustics) / waves, vec4(clamp(_50.daytimeAlpha - waterShadow, 0.300000011920928955078125, 1.0)));
    spec = vec4(mix(spec.xyz, spec.xyz * waterColour.xyz, vec3(0.64999997615814208984375)), spec.w);
    fragColor = vec4(mix(fragColor.xyz, fragColor.xyz + spec.xyz, vec3(0.75 + (0.25 * _50.daytimeAlpha))), 1.0);
    if (_50.isPuddle != 0u)
    {
        vec2 param_36 = uv1;
        vec2 param_37 = uv + vec2(0.300000011920928955078125);
        fragColor *= (vec4(1.0) - vec4((((((waterColour.xyz * 0.800000011920928955078125) * smoothstep(0.5, 0.699999988079071044921875, reflectionMask)) * 1.5) * ((1.0 - fetchImageTexture(param_36, param_37).w) * 2.0)) * 0.5) * _50.daytimeAlpha, 0.0));
    }
    else
    {
        fragColor += clamp(foamMask, vec4(0.0), vec4(0.300000011920928955078125));
    }
    vec4 param_38 = maskUVs;
    float param_39 = _50.timeRaw;
    fragColor *= ((1.0 - rawMask.y) * fetchMaskTexture(mask1Texture, mask2Texture, param_38, param_39));
    lightColor = vec4(0.0, 0.0, 0.0, fragColor.w * _50.lightmapAlpha);
}

