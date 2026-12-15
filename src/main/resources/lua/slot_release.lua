local slotKey = KEYS[1]
local slotNo = ARGV[1]
local baoId = ARGV[2]

local current = redis.call('HGET', slotKey, slotNo)
if current == baoId then
    redis.call('HDEL', slotKey, slotNo)
    return 1
end

return 0
