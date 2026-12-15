local slotKey = KEYS[1]
local slotNo = ARGV[1]
local baoId = ARGV[2]

local current = redis.call('HGET', slotKey, slotNo)
if current == baoId then
    return 1
end

if current then
    return 0
end

redis.call('HSET', slotKey, slotNo, baoId)
return 1
