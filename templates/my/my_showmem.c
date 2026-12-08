#include "../../include/my.h"

static void put_hex(unsigned long nb, int digits)
{
    char const *hex = "0123456789abcdef";
    int const base = 16;

    if (digits > 1) {
        put_hex(nb / base, digits - 1);
    }
    my_putchar(hex[nb % base]);
}

static void put_bytes(char const *line, int count, int width)
{
    int const byte_digits = 2;
    int i = 0;

    while (i < width) {
        if (i < count) {
            put_hex((unsigned char)line[i], byte_digits);
        } else {
            my_putstr("  ");
        }
        if (i % 2 == 1) {
            my_putchar(' ');
        }
        i++;
    }
}

static void put_text(char const *line, int count)
{
    int i = 0;

    while (i < count) {
        if (line[i] >= ' ' && line[i] <= '~') {
            my_putchar(line[i]);
        } else {
            my_putchar('.');
        }
        i++;
    }
}

int my_showmem(char const *str, int size)
{
    int const width = 16;
    int const offset_digits = 8;
    int offset = 0;
    int count;

    while (offset < size) {
        count = size - offset < width ? size - offset : width;
        put_hex(offset, offset_digits);
        my_putstr(": ");
        put_bytes(&str[offset], count, width);
        my_putchar(' ');
        put_text(&str[offset], count);
        my_putchar('\n');
        offset += width;
    }
    return 0;
}
