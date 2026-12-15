package com.powerbank.service;

import com.powerbank.config.PowerbankProperties;
import com.powerbank.dto.NearbyCabinet;
import com.powerbank.entity.Cabinet;
import com.powerbank.mapper.CabinetMapper;
import org.springframework.data.geo.Circle;
import org.springframework.data.geo.Distance;
import org.springframework.data.geo.GeoResult;
import org.springframework.data.geo.GeoResults;
import org.springframework.data.geo.Point;
import org.springframework.data.redis.connection.RedisGeoCommands;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;

@Service
public class CabinetGeoService {

    private final StringRedisTemplate redis;
    private final CabinetMapper cabinetMapper;
    private final SlotCacheService slotCacheService;
    private final PowerbankProperties properties;

    public CabinetGeoService(StringRedisTemplate redis,
                             CabinetMapper cabinetMapper,
                             SlotCacheService slotCacheService,
                             PowerbankProperties properties) {
        this.redis = redis;
        this.cabinetMapper = cabinetMapper;
        this.slotCacheService = slotCacheService;
        this.properties = properties;
    }

    public String geoKey() {
        return properties.getGeo().getKey();
    }

    public void add(Cabinet cabinet) {
        redis.opsForGeo().add(geoKey(),
                new Point(cabinet.getLng().doubleValue(), cabinet.getLat().doubleValue()),
                cabinet.getCabinetNo());
    }

    public void remove(String cabinetNo) {
        redis.opsForGeo().remove(geoKey(), cabinetNo);
    }

    public void rebuildAll() {
        redis.delete(geoKey());
        List<Cabinet> cabinets = cabinetMapper.selectList(null);
        for (Cabinet cabinet : cabinets) {
            if (cabinet.getStatus() != null && cabinet.getStatus() == 1) {
                add(cabinet);
            }
        }
    }

    public List<NearbyCabinet> nearby(double lng, double lat, Double radius, boolean includeFull) {
        double meters = radius == null ? properties.getGeo().getDefaultRadius() : radius;
        Circle circle = new Circle(new Point(lng, lat),
                new Distance(meters, RedisGeoCommands.DistanceUnit.METERS));
        RedisGeoCommands.GeoRadiusCommandArgs args = RedisGeoCommands.GeoRadiusCommandArgs
                .newGeoRadiusArgs()
                .includeDistance()
                .sortAscending()
                .limit(properties.getGeo().getMaxCabinets());

        GeoResults<RedisGeoCommands.GeoLocation<String>> results =
                redis.opsForGeo().radius(geoKey(), circle, args);

        List<NearbyCabinet> list = new ArrayList<>();
        if (results == null) {
            return list;
        }
        for (GeoResult<RedisGeoCommands.GeoLocation<String>> result : results) {
            String cabinetNo = result.getContent().getName();
            Cabinet cabinet = cabinetMapper.selectById(cabinetNo);
            if (cabinet == null || cabinet.getStatus() == null || cabinet.getStatus() == 0) {
                continue;
            }
            int empty = slotCacheService.emptySlots(cabinet);
            if (empty <= 0 && !includeFull) {
                continue;
            }
            double distance = result.getDistance() == null ? 0 : result.getDistance().getValue();
            list.add(new NearbyCabinet(cabinetNo, cabinet.getName(), distance, empty,
                    cabinet.getLng(), cabinet.getLat()));
        }
        return list;
    }
}
