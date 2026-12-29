// =====================================
// קובץ: WaitlistRepository.cs
// שכבה: Infrastructure → Repositories
// תפקיד: גישה לנתוני רשימת ההמתנה.
//         מוני המיילים מתעדכנים בעדכון ישיר (ExecuteUpdate), בלי SaveChanges.
// =====================================

using AppointmentManager.Domain.Entities;
using AppointmentManager.Domain.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace AppointmentManager.Infrastructure.Repositories
{
    public class WaitlistRepository : IWaitlistRepository
    {
        private readonly ApplicationDbContext _context;

        public WaitlistRepository(ApplicationDbContext context) => _context = context;

        public async Task<List<WaitlistEntry>> GetActiveByClientAsync(Guid clientId, DateTime today) =>
            await _context.WaitlistEntries
                .AsNoTracking()
                .Where(e => e.ClientId == clientId && e.Date >= today.Date)
                .OrderBy(e => e.Date)
                .ThenBy(e => e.Part)
                .ToListAsync();

        public async Task<List<WaitlistEntry>> GetForDayWithClientsAsync(DateTime date) =>
            await _context.WaitlistEntries
                .AsNoTracking()
                .Include(e => e.Client)
                .Where(e => e.Date == date.Date)
                .OrderBy(e => e.CreatedAt)
                .ToListAsync();

        public async Task<List<WaitlistEntry>> GetRangeWithClientsAsync(DateTime from, DateTime to) =>
            await _context.WaitlistEntries
                .AsNoTracking()
                .Include(e => e.Client)
                .Where(e => e.Date >= from.Date && e.Date <= to.Date)
                .OrderBy(e => e.Date)
                .ThenBy(e => e.Part)
                .ThenBy(e => e.CreatedAt)
                .ToListAsync();

        public async Task<WaitlistEntry?> GetByIdAsync(Guid id) =>
            await _context.WaitlistEntries.FirstOrDefaultAsync(e => e.Id == id);

        public async Task<bool> RecordNotificationAsync(Guid id, string notifiedTimes, DateTime notifiedAt) =>
            await _context.WaitlistEntries
                .Where(e => e.Id == id)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(e => e.NotifiedTimes, notifiedTimes)
                    .SetProperty(e => e.EmailsSent, e => e.EmailsSent + 1)
                    .SetProperty(e => e.LastNotifiedAt, notifiedAt)) > 0;

        public async Task<int> RemoveForClientDayAsync(Guid clientId, DateTime date) =>
            await _context.WaitlistEntries
                .Where(e => e.ClientId == clientId && e.Date == date.Date)
                .ExecuteDeleteAsync();

        public async Task AddAsync(WaitlistEntry entry) =>
            await _context.WaitlistEntries.AddAsync(entry);

        public void Remove(WaitlistEntry entry) =>
            _context.WaitlistEntries.Remove(entry);
    }
}
