export const roomTypeLabels = {
  regular: 'Kamar biasa',
  isolation: 'Isolasi',
};

export const roomType = room => room.className.trim().toLowerCase() === 'isolasi' ? 'isolation' : 'regular';
