local slotKey = KEYS[1]
local baoId = ARGV[1]
local total = tonumber(ARGV[2])

for i = 0, total - 1 do
    if redis.call('HEXISTS', slotKey, i) == 0 then
        redis.call('HSET', slotKey, i, baoId)
        return i
    end
end

return -1
