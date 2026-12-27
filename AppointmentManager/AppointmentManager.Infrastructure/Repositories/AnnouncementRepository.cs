// =====================================
// קובץ: AnnouncementRepository.cs
// שכבה: Infrastructure → Repositories
// תפקיד: גישה לנתוני ההודעות הכלליות.
//         אין כאן UpdateAsync: ההודעה נטענת במעקב שינויים, ו-EF שומר רק את
//         העמודות שהשתנו. כך עריכה של המנהלת לא דורסת את מוני השליחה שהג'וב
//         מעדכן במקביל, ולהפך.
// =====================================

using AppointmentManager.Domain;
using AppointmentManager.Domain.Entities;
using AppointmentManager.Domain.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace AppointmentManager.Infrastructure.Repositories
{
    public class AnnouncementRepository : IAnnouncementRepository
    {
        private readonly ApplicationDbContext _context;

        public AnnouncementRepository(ApplicationDbContext context) => _context = context;

        public async Task<List<Announcement>> GetAllAsync() =>
            await _context.Announcements
                .AsNoTracking()
                .OrderByDescending(a => a.CreatedAt)
                .ToListAsync();

        public async Task<List<Announcement>> GetActiveAsync(DateOnly today) =>
            await _context.Announcements
                .AsNoTracking()
                .Where(a => a.ExpiresOn == null || a.ExpiresOn >= today)
                .OrderByDescending(a => a.IsUrgent)
                .ThenByDescending(a => a.CreatedAt)
                .ToListAsync();

        public async Task<Announcement?> GetByIdAsync(Guid id) =>
            await _context.Announcements.FirstOrDefaultAsync(a => a.Id == id);

        public async Task<List<Guid>> GetSendingIdsAsync() =>
            await _context.Announcements
                .Where(a => a.EmailStatus == AnnouncementEmailStatus.Sending)
                .Select(a => a.Id)
                .ToListAsync();

        public async Task AddAsync(Announcement announcement) =>
            await _context.Announcements.AddAsync(announcement);

        public void Remove(Announcement announcement) =>
            _context.Announcements.Remove(announcement);
    }
}
